export type LearningCategoryId =
  | 'stock-market-basics'
  | 'financial-statements'
  | 'valuation-ratios'
  | 'profitability-efficiency'
  | 'leverage-solvency'
  | 'cash-flow-quality'
  | 'technical-analysis'
  | 'microstructure-orders'
  | 'mutual-funds'
  | 'etfs-index-investing'
  | 'bonds-debt'
  | 'fixed-income-yields'
  | 'portfolio-management'
  | 'risk-management-riskray'
  | 'institutional-shark-lens'
  | 'macroeconomics-policy'
  | 'corporate-actions'
  | 'indices-benchmarking'
  | 'derivatives-hedging'
  | 'investment-philosophy';

export type DifficultyLevel = 'Beginner' | 'Intermediate' | 'Advanced';

export type VideoTemplateType =
  | 'formula_explanation'
  | 'step_by_step_calculation'
  | 'two_company_comparison'
  | 'business_analogy'
  | 'financial_statement_breakdown'
  | 'cash_flow_animation'
  | 'market_price_movement'
  | 'risk_return_demonstration'
  | 'portfolio_allocation'
  | 'bond_yield_rate_movement'
  | 'technical_indicator_explanation'
  | 'timeline_explanation';

export interface VideoSceneData {
  id: string;
  title: string;
  visualType: VideoTemplateType;
  caption: string;
  narrationText: string;
  durationSeconds: number;
  highlightMetric?: string;
  leftLabel?: string;
  leftValue?: string;
  rightLabel?: string;
  rightValue?: string;
  resultLabel?: string;
  resultValue?: string;
  formulaParts?: [string, string, string];
  bars?: Array<{ label: string; value: number; display: string; color?: 'emerald' | 'blue' | 'amber' | 'rose' }>;
  points?: number[];
  steps?: string[];
}

export interface LearningCategoryMeta {
  id: LearningCategoryId;
  title: string;
  subtitle: string;
  accentColor: string;
}

export interface LearningPathMeta {
  id: string;
  title: string;
  description: string;
  difficulty: DifficultyLevel;
  conceptSlugs: string[];
}

export interface LearningInterpretationRange {
  label: string;
  condition: string;
  meaning: string;
  tone: 'positive' | 'neutral' | 'caution';
}

export interface LearningNorthManLocation {
  module: string;
  route: string;
  note: string;
}

export interface LearningConcept {
  slug: string;
  title: string;
  shortName?: string;
  aliases: string[];
  categoryId: LearningCategoryId;
  difficulty: DifficultyLevel;
  shortMeaning: string;
  videoTitle: string;
  videoDurationSeconds: number;
  videoScenes: VideoSceneData[];
  analogy: {
    title: string;
    story: string;
  };
  example: {
    title: string;
    scenario: string;
    steps: Array<{ label: string; detail: string; value?: string }>;
    takeaway: string;
    illustrativeNote: string;
  };
  formula: {
    expression: string;
    variables: Array<{ symbol: string; meaning: string }>;
    unit: string;
    note?: string;
  };
  interpretation: {
    summary: string;
    ranges: LearningInterpretationRange[];
  };
  mistakes: string[];
  usedOnNorthMan: LearningNorthManLocation[];
  relatedSlugs: string[];
}

export interface DiscoveredConceptEntry {
  slug: string;
  label: string;
  categoryId: LearningCategoryId;
  aliases: string[];
  northmanModule: string;
}

export interface LearningCoverageManifest {
  discoveredConceptsCount: number;
  completedLessonsCount: number;
  completedVideosCount: number;
  remainingReviewCount: number;
  categoryCount: number;
}
