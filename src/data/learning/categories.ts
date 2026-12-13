import type { LearningCategoryMeta, LearningPathMeta } from '../../types/learning';

export const LEARNING_CATEGORIES: LearningCategoryMeta[] = [
  {
    id: 'stock-market-basics',
    title: 'Stock Market Basics',
    subtitle: 'Shares, market capitalization, enterprise value, and how listed markets operate.',
    accentColor: '#00D084',
  },
  {
    id: 'financial-statements',
    title: 'Financial Statements',
    subtitle: 'Income statements, balance sheets, shareholders equity, and debt structure.',
    accentColor: '#3185FF',
  },
  {
    id: 'valuation-ratios',
    title: 'Valuation Ratios',
    subtitle: 'P/E, P/B, EV/EBITDA, PEG, and measuring price against intrinsic business value.',
    accentColor: '#00D084',
  },
  {
    id: 'profitability-efficiency',
    title: 'Profitability & Capital Efficiency',
    subtitle: 'ROE, ROCE, operating margins, and how effectively management deploys capital.',
    accentColor: '#F5B942',
  },
  {
    id: 'leverage-solvency',
    title: 'Leverage & Solvency',
    subtitle: 'Debt-to-equity, interest coverage, liquidity cushions, and balance-sheet stress resilience.',
    accentColor: '#FF4567',
  },
  {
    id: 'cash-flow-quality',
    title: 'Cash Flow & Earnings Quality',
    subtitle: 'Operating cash flow, Free Cash Flow, OCF-to-PAT conversion, and working capital.',
    accentColor: '#00D084',
  },
  {
    id: 'technical-analysis',
    title: 'Technical Analysis',
    subtitle: 'RSI, MACD, moving averages, Bollinger Bands, ATR, VWAP, and trend structure.',
    accentColor: '#3185FF',
  },
  {
    id: 'microstructure-orders',
    title: 'Market Microstructure & Orders',
    subtitle: 'Bid-ask spreads, market vs limit orders, stop-loss mechanics, and bracket execution.',
    accentColor: '#5EA1FF',
  },
  {
    id: 'mutual-funds',
    title: 'Mutual Funds',
    subtitle: 'NAV, rolling returns, expense ratios, SIPs, and direct vs regular plan alpha.',
    accentColor: '#00D084',
  },
  {
    id: 'etfs-index-investing',
    title: 'ETFs & Index Investing',
    subtitle: 'Tracking error, iNAV vs market price, premium/discount arbitrage, and passive core indexing.',
    accentColor: '#3185FF',
  },
  {
    id: 'bonds-debt',
    title: 'Bonds & Debt Securities',
    subtitle: 'Yield to Maturity, clean vs dirty price, accrued interest, and sovereign vs corporate credit.',
    accentColor: '#F5B942',
  },
  {
    id: 'fixed-income-yields',
    title: 'Fixed Income & Yield Curves',
    subtitle: 'Modified duration, convexity, DV01 rate shock sensitivity, and 2s10s curve shape.',
    accentColor: '#3185FF',
  },
  {
    id: 'portfolio-management',
    title: 'Portfolio Management',
    subtitle: 'Asset allocation, rebalancing, correlation, HHI concentration, and position sizing.',
    accentColor: '#00D084',
  },
  {
    id: 'risk-management-riskray',
    title: 'Risk Management & RiskRay',
    subtitle: 'Volatility, Sharpe, Sortino, Maximum Drawdown, Beta, Alpha, and the 8-layer RiskRay score.',
    accentColor: '#FF4567',
  },
  {
    id: 'institutional-shark-lens',
    title: 'Institutional Capital & Shark Lens',
    subtitle: 'FII/DII flows, SEC 13F filings, Form 4 insider activity, and bulk/block deal signals.',
    accentColor: '#5EA1FF',
  },
  {
    id: 'macroeconomics-policy',
    title: 'Macroeconomics & Monetary Policy',
    subtitle: 'RBI repo rate, LAF policy corridor, inflation, GDP sensitivity, and USD/INR dynamics.',
    accentColor: '#F5B942',
  },
  {
    id: 'corporate-actions',
    title: 'Corporate Actions & Events',
    subtitle: 'Dividends, ex-dates, stock splits, bonus issues, rights offerings, and buybacks.',
    accentColor: '#00D084',
  },
  {
    id: 'indices-benchmarking',
    title: 'Indices & Benchmarking',
    subtitle: 'Float-adjusted weights, equal-weight methodologies, rebalancing rules, and excess return.',
    accentColor: '#3185FF',
  },
  {
    id: 'derivatives-hedging',
    title: 'Derivatives & Hedging',
    subtitle: 'Futures, call/put options, implied volatility, open interest, and portfolio protection.',
    accentColor: '#F5B942',
  },
  {
    id: 'investment-philosophy',
    title: 'Investment Philosophy & Mistakes',
    subtitle: 'Margin of safety, compounding discipline, value traps, and avoiding behavioral biases.',
    accentColor: '#00D084',
  },
];

export const LEARNING_PATHS: LearningPathMeta[] = [
  {
    id: 'start-from-zero',
    title: 'Start from Zero',
    description: 'Essential foundation covering ownership, market cap, valuation, and compounding discipline.',
    difficulty: 'Beginner',
    conceptSlugs: ['market-capitalization', 'price-to-book-ratio', 'price-to-earnings-ratio', 'net-asset-value', 'margin-of-safety'],
  },
  {
    id: 'fundamental-equity',
    title: 'Fundamental Equity Investing',
    description: 'Evaluate financial quality, capital efficiency, cash conversion, and balance sheet strength.',
    difficulty: 'Intermediate',
    conceptSlugs: ['return-on-capital-employed', 'return-on-equity', 'free-cash-flow', 'ev-to-ebitda', 'debt-to-equity'],
  },
  {
    id: 'technical-market-reading',
    title: 'Technical & Market Reading',
    description: 'Interpret momentum, volatility regimes, trend averages, and order execution mechanics.',
    difficulty: 'Intermediate',
    conceptSlugs: ['relative-strength-index', 'macd-indicator', 'moving-averages-sma-ema', 'vwap-execution', 'limit-vs-market-orders'],
  },
  {
    id: 'funds-fixed-income',
    title: 'Funds & Fixed Income',
    description: 'Master Mutual Fund consistency, ETF tracking spreads, bond YTM math, and yield curve duration.',
    difficulty: 'Intermediate',
    conceptSlugs: ['rolling-returns', 'etf-tracking-error', 'yield-to-maturity', 'modified-duration', 'yield-curve-spread'],
  },
  {
    id: 'portfolio-risk-riskray',
    title: 'Portfolio Risk & RiskRay',
    description: 'Measure downside volatility, concentration HHI, institutional flows, and NorthMan RiskRay layers.',
    difficulty: 'Advanced',
    conceptSlugs: ['sharpe-and-sortino-ratio', 'maximum-drawdown', 'riskray-framework', 'concentration-hhi', 'fii-dii-institutional-flows'],
  },
];
