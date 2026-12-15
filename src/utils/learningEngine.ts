import {
  COMPLETED_LEARNING_CONCEPTS,
  DISCOVERED_CONCEPT_REGISTRY,
  LEARNING_CATEGORIES,
  LEARNING_COVERAGE_MANIFEST,
  LEARNING_PATHS,
} from '../data/learning/index.ts';
import type {
  DifficultyLevel,
  LearningCategoryId,
  LearningCategoryMeta,
  LearningConcept,
  LearningCoverageManifest,
  LearningPathMeta,
} from '../types/learning';

const COMPLETED_BY_SLUG = new Map<string, LearningConcept>(
  COMPLETED_LEARNING_CONCEPTS.map((concept) => [concept.slug.toLowerCase(), concept])
);

const CATEGORY_BY_ID = new Map<LearningCategoryId, LearningCategoryMeta>(
  LEARNING_CATEGORIES.map((category) => [category.id, category])
);

export function normalizeTermToken(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/\([^)]*\)/g, (match) => ` ${match.slice(1, -1)} `)
    .replace(/[^a-z0-9/]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripSlashCompact(raw: string): string {
  return normalizeTermToken(raw).replace(/[^a-z0-9]/g, '');
}

const SYNONYM_MAP: Array<[string[], string]> = [
  [['pb', 'p/b', 'p b', 'pb ratio', 'p/b ratio', 'price to book', 'price/book', 'price to book ratio', 'book multiple', 'p/bv'], 'price-to-book-ratio'],
  [['pe', 'p/e', 'p e', 'pe ratio', 'p/e ratio', 'price to earnings', 'price/earnings', 'trailing pe', 'forward pe', 'earnings multiple'], 'price-to-earnings-ratio'],
  [['ev/ebitda', 'ev ebitda', 'ev to ebitda', 'enterprise multiple'], 'ev-to-ebitda'],
  [['peg', 'peg ratio', 'price earnings to growth'], 'peg-ratio'],
  [['p/s', 'ps', 'ps ratio', 'p/s ratio', 'price to sales', 'price/sales'], 'price-to-sales-ratio'],
  [['dividend yield', 'cash yield', 'div yield'], 'dividend-yield'],
  [['dcf', 'intrinsic value', 'discounted cash flow', 'fair value', 'terminal value', 'wacc'], 'intrinsic-value-dcf'],
  [['market cap', 'market capitalization', 'm-cap', 'mcap', 'equity value'], 'market-capitalization'],
  [['enterprise value', 'ev', 'firm value'], 'enterprise-value'],
  [['revenue', 'top line', 'sales', 'gross profit', 'net profit', 'pat', 'ebitda', 'revenue vs profit'], 'revenue-vs-profit'],
  [['eps', 'earnings per share', 'diluted eps', 'basic eps'], 'earnings-per-share'],
  [['roce', 'return on capital employed', 'capital efficiency'], 'return-on-capital-employed'],
  [['roe', 'return on equity', 'ronw', 'return on net worth'], 'return-on-equity'],
  [['operating margin', 'opm', 'ebit margin', 'operating profit margin', 'margin'], 'operating-margin'],
  [['debt to equity', 'd/e', 'debt/equity', 'de ratio', 'leverage ratio', 'financial leverage'], 'debt-to-equity'],
  [['interest coverage', 'icr', 'times interest earned', 'interest coverage ratio'], 'interest-coverage-ratio'],
  [['current ratio', 'liquidity ratio', 'quick ratio', 'short term liquidity'], 'current-ratio'],
  [['fcf', 'free cash flow', 'fcff', 'free cash flow to firm', 'fcf yield'], 'free-cash-flow'],
  [['cfo', 'ocf', 'operating cash flow', 'cash flow from operations'], 'operating-cash-flow'],
  [['ocf/pat', 'ocf to pat', 'cash conversion', 'cash conversion ratio', 'earnings quality'], 'ocf-to-pat-conversion'],
  [['ccc', 'cash conversion cycle', 'working capital cycle', 'working capital', 'receivables days', 'inventory days'], 'working-capital-cycle'],
  [['rsi', 'rsi 14', 'relative strength index', 'overbought', 'oversold'], 'relative-strength-index'],
  [['macd', 'moving average convergence divergence', 'macd signal', 'macd histogram'], 'macd-indicator'],
  [['sma', 'ema', 'dma', '20 dma', '50 dma', '200 dma', 'moving average', 'moving averages', 'golden cross', 'death cross'], 'moving-averages-sma-ema'],
  [['bollinger', 'bollinger bands', 'volatility squeeze', 'bb'], 'bollinger-bands'],
  [['vwap', 'volume weighted average price', 'volume weighted'], 'vwap-execution'],
  [['atr', 'atr 14', 'average true range', 'true range'], 'average-true-range'],
  [['support', 'resistance', 'support and resistance', 'breakout level'], 'support-and-resistance'],
  [['market order', 'limit order', 'market vs limit', 'order types', 'bid ask spread', 'slippage'], 'limit-vs-market-orders'],
  [['stop loss', 'sl', 'sl order', 'stop limit', 'trigger price'], 'stop-loss-orders'],
  [['bracket order', 'oco', 'one cancels other', 'bracket oco'], 'bracket-oco-orders'],
  [['nav', 'net asset value', 'fund nav', 'unit price'], 'net-asset-value'],
  [['rolling return', 'rolling returns', '3y rolling', '5y rolling', 'rolling consistency'], 'rolling-returns'],
  [['cagr', 'annualized return', 'compound annual growth rate', 'xirr'], 'cagr-annualized-return'],
  [['ter', 'expense ratio', 'total expense ratio', 'direct vs regular'], 'expense-ratio'],
  [['tracking error', 'tracking difference', 'etf tracking'], 'etf-tracking-error'],
  [['price vs nav', 'inav', 'indicative nav', 'etf premium', 'etf discount', 'premium discount'], 'etf-premium-discount-nav'],
  [['ytm', 'yield to maturity', 'bond yield', 'redemption yield'], 'yield-to-maturity'],
  [['coupon', 'coupon rate', 'current yield', 'nominal coupon', 'coupon vs ytm'], 'coupon-vs-ytm'],
  [['clean price', 'dirty price', 'accrued interest', 'clean vs dirty'], 'clean-vs-dirty-price'],
  [['modified duration', 'duration', 'bond duration', 'macaulay duration', 'rate shock'], 'modified-duration'],
  [['convexity', 'bond convexity', 'curvature'], 'bond-convexity'],
  [['dv01', 'pv01', 'basis point value', 'bps sensitivity'], 'dv01-rate-sensitivity'],
  [['yield curve', '2s10s', '2s10s spread', 'inverted yield curve', 'term structure', 'curve slope'], 'yield-curve-spread'],
  [['riskray', 'risk score', '8 risk layers', 'riskray framework'], 'riskray-framework'],
  [['sharpe', 'sharpe ratio', 'sortino', 'sortino ratio', 'risk adjusted return'], 'sharpe-and-sortino-ratio'],
  [['max drawdown', 'maximum drawdown', 'drawdown', 'peak to trough', 'drawdown recovery'], 'maximum-drawdown'],
  [['volatility', 'annualized volatility', 'standard deviation', 'std dev'], 'volatility-standard-deviation'],
  [['beta', 'systematic risk', 'market sensitivity'], 'beta-market-sensitivity'],
  [['alpha', 'jensen alpha', 'upside capture', 'downside capture', 'capture ratio'], 'alpha-and-capture-ratios'],
  [['hhi', 'herfindahl', 'concentration', 'concentration risk', 'top holding concentration'], 'concentration-hhi'],
  [['correlation', 'diversification', 'covariance', 'asset allocation'], 'diversification-correlation'],
  [['fii', 'dii', 'fpi', 'fii flows', 'dii flows', 'institutional flows'], 'fii-dii-institutional-flows'],
  [['13f', 'form 13f', 'sec 13f', 'institutional holdings'], 'sec-form-13f-filings'],
  [['form 4', 'insider', 'insider buying', 'sast', 'bulk deal', 'block deal', 'bulk deals'], 'insider-activity-signals'],
  [['repo rate', 'rbi repo', 'policy corridor', 'sdf', 'msf', 'rbi policy'], 'rbi-repo-rate-corridor'],
  [['inflation', 'cpi', 'core cpi', 'real interest rate', 'wpi'], 'inflation-and-interest-rates'],
  [['ex-date', 'ex date', 'record date', 'dividend payout', 'dividends'], 'dividends-and-ex-dates'],
  [['stock split', 'bonus issue', 'bonus share', 'split vs bonus'], 'stock-splits-vs-bonus'],
  [['buyback', 'share buyback', 'share repurchase', 'tender offer'], 'share-buybacks'],
  [['index weight', 'equal weight', 'free float', 'float adjusted', 'market cap weighted', 'methodology'], 'index-weighting-methodologies'],
  [['tri', 'total return index', 'price return index', 'benchmark'], 'total-return-index'],
  [['futures', 'index futures', 'stock futures', 'cost of carry', 'basis'], 'futures-and-hedging-basics'],
  [['call option', 'put option', 'options', 'strike price', 'option premium', 'implied volatility'], 'call-and-put-options'],
  [['margin of safety', 'valuation cushion', 'downside protection'], 'margin-of-safety'],
  [['compounding', 'rule of 72', 'loss asymmetry', 'compound interest'], 'power-of-compounding'],
  [['value trap', 'deep value', 'cheap for a reason'], 'avoiding-value-traps'],
];

const EXACT_TOKEN_INDEX = new Map<string, string>();
const COMPACT_TOKEN_INDEX = new Map<string, string>();

for (const concept of COMPLETED_LEARNING_CONCEPTS) {
  const candidates = [concept.slug, concept.title, concept.shortName ?? '', ...concept.aliases];
  for (const candidate of candidates) {
    const norm = normalizeTermToken(candidate);
    if (norm && !EXACT_TOKEN_INDEX.has(norm)) {
      EXACT_TOKEN_INDEX.set(norm, concept.slug);
    }
    const compact = stripSlashCompact(candidate);
    if (compact && !COMPACT_TOKEN_INDEX.has(compact)) {
      COMPACT_TOKEN_INDEX.set(compact, concept.slug);
    }
  }
}

for (const [tokens, slug] of SYNONYM_MAP) {
  if (!COMPLETED_BY_SLUG.has(slug)) continue;
  for (const token of tokens) {
    const norm = normalizeTermToken(token);
    if (norm && !EXACT_TOKEN_INDEX.has(norm)) {
      EXACT_TOKEN_INDEX.set(norm, slug);
    }
    const compact = stripSlashCompact(token);
    if (compact && !COMPACT_TOKEN_INDEX.has(compact)) {
      COMPACT_TOKEN_INDEX.set(compact, slug);
    }
  }
}

export function resolveLearningConceptId(termOrAlias: string): string | null {
  if (!termOrAlias || !termOrAlias.trim()) return null;

  const trimmed = termOrAlias.trim().toLowerCase();
  if (COMPLETED_BY_SLUG.has(trimmed)) {
    return trimmed;
  }

  const normalized = normalizeTermToken(termOrAlias);
  if (!normalized) return null;

  const exactHit = EXACT_TOKEN_INDEX.get(normalized);
  if (exactHit) return exactHit;

  const compact = stripSlashCompact(termOrAlias);
  const compactHit = COMPACT_TOKEN_INDEX.get(compact);
  if (compactHit) return compactHit;

  // Word-boundary phrase resolution against known aliases (longest match first)
  const paddedNormalized = ` ${normalized} `;
  let bestSlug: string | null = null;
  let bestLength = 0;
  for (const [token, slug] of EXACT_TOKEN_INDEX.entries()) {
    if (token.length < 3) continue;
    if (paddedNormalized.includes(` ${token} `) && token.length > bestLength) {
      bestLength = token.length;
      bestSlug = slug;
    }
  }
  if (bestSlug) return bestSlug;

  // Fallback: map discovered audit term to its category's flagship completed lesson if exact term isn't finished yet
  const discoveredHit = DISCOVERED_CONCEPT_REGISTRY.find(
    (item) =>
      item.slug === trimmed ||
      normalizeTermToken(item.label) === normalized ||
      item.aliases.some((alias) => normalizeTermToken(alias) === normalized)
  );
  if (discoveredHit) {
    if (COMPLETED_BY_SLUG.has(discoveredHit.slug)) {
      return discoveredHit.slug;
    }
    const categoryLesson = COMPLETED_LEARNING_CONCEPTS.find(
      (c) => c.categoryId === discoveredHit.categoryId
    );
    if (categoryLesson) return categoryLesson.slug;
  }

  return null;
}

export function getCompletedConceptBySlug(slug: string): LearningConcept | undefined {
  if (!slug) return undefined;
  return COMPLETED_BY_SLUG.get(slug.toLowerCase());
}

export function getCategoryMeta(categoryId: LearningCategoryId): LearningCategoryMeta | undefined {
  return CATEGORY_BY_ID.get(categoryId);
}

export function getRelatedConcepts(concept: LearningConcept): LearningConcept[] {
  const results: LearningConcept[] = [];
  const seen = new Set<string>([concept.slug]);

  for (const slug of concept.relatedSlugs) {
    const match = COMPLETED_BY_SLUG.get(slug.toLowerCase());
    if (match && !seen.has(match.slug)) {
      seen.add(match.slug);
      results.push(match);
    }
  }

  if (results.length < 3) {
    for (const sibling of COMPLETED_LEARNING_CONCEPTS) {
      if (sibling.categoryId === concept.categoryId && !seen.has(sibling.slug)) {
        seen.add(sibling.slug);
        results.push(sibling);
      }
      if (results.length >= 4) break;
    }
  }

  return results;
}

export function searchLearningConcepts(
  query: string,
  categoryFilter: LearningCategoryId | 'all' = 'all',
  difficultyFilter: DifficultyLevel | 'all' = 'all'
): LearningConcept[] {
  const pool = COMPLETED_LEARNING_CONCEPTS.filter((concept) => {
    if (categoryFilter !== 'all' && concept.categoryId !== categoryFilter) return false;
    if (difficultyFilter !== 'all' && concept.difficulty !== difficultyFilter) return false;
    return true;
  });

  const q = normalizeTermToken(query);
  const qCompact = stripSlashCompact(query);
  if (!q) return pool;

  const directResolvedSlug = resolveLearningConceptId(query);

  const scored: Array<{ concept: LearningConcept; score: number }> = [];

  for (const concept of pool) {
    let score = 0;
    const slugNorm = normalizeTermToken(concept.slug);
    const titleNorm = normalizeTermToken(concept.title);
    const shortNorm = normalizeTermToken(concept.shortName ?? '');
    const catTitleNorm = normalizeTermToken(CATEGORY_BY_ID.get(concept.categoryId)?.title ?? '');

    if (directResolvedSlug === concept.slug) score += 200;
    if (concept.slug === query.trim().toLowerCase() || slugNorm === q) score += 160;
    if (titleNorm === q || shortNorm === q) score += 150;
    if (concept.aliases.some((alias) => normalizeTermToken(alias) === q || stripSlashCompact(alias) === qCompact)) {
      score += 140;
    }
    if (titleNorm.startsWith(q) || shortNorm.startsWith(q)) score += 90;
    if (titleNorm.includes(q) || shortNorm.includes(q)) score += 70;
    if (concept.aliases.some((alias) => normalizeTermToken(alias).includes(q))) score += 60;
    if (catTitleNorm.includes(q)) score += 35;
    if (normalizeTermToken(concept.shortMeaning).includes(q)) score += 20;
    if (normalizeTermToken(concept.analogy.story).includes(q)) score += 10;

    if (score > 0) {
      scored.push({ concept, score });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.concept.title.localeCompare(b.concept.title));
  return scored.map((item) => item.concept);
}

export function getLearningCoverageManifest(): LearningCoverageManifest {
  return LEARNING_COVERAGE_MANIFEST;
}

export function getAllLearningCategories(): LearningCategoryMeta[] {
  return LEARNING_CATEGORIES;
}

export function getAllLearningPaths(): LearningPathMeta[] {
  return LEARNING_PATHS;
}

export function getCompletedConceptsCountByCategory(): Record<LearningCategoryId, number> {
  const counts = {} as Record<LearningCategoryId, number>;
  for (const category of LEARNING_CATEGORIES) {
    counts[category.id] = 0;
  }
  for (const concept of COMPLETED_LEARNING_CONCEPTS) {
    counts[concept.categoryId] = (counts[concept.categoryId] ?? 0) + 1;
  }
  return counts;
}
