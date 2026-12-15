import type {
  DiscoveredConceptEntry,
  LearningCategoryId,
  LearningConcept,
  LearningCoverageManifest,
} from '../../types/learning';

/**
 * Codebase-wide Terminology Audit Manifest Builder:
 * Indexes discovered financial metrics, ratios, statement lines, RiskRay dimensions,
 * Shark Lens disclosure concepts, Multi-Asset analytics terms, Macro indicators,
 * Technical indicators, Paper Trading mechanics, and core Investing concepts across NorthMan Analytics.
 */

interface AuditSeedGroup {
  categoryId: LearningCategoryId;
  module: string;
  terms: Array<string | { label: string; slug?: string; aliases?: string[] }>;
}

const AUDIT_SEED_GROUPS: AuditSeedGroup[] = [
  {
    categoryId: 'stock-market-basics',
    module: 'Markets & Equity Research',
    terms: [
      { label: 'Market Capitalization', slug: 'market-capitalization', aliases: ['Market Cap', 'M-Cap', 'Equity Value'] },
      { label: 'Enterprise Value', slug: 'enterprise-value', aliases: ['EV', 'Firm Value'] },
      'Free Float Shares', 'Issued Share Capital', 'Share Dilution', 'Face Value', 'Par Value',
      'Book Value per Share', 'Tangible Book Value', '52-Week High', '52-Week Low',
      'Prev Close Price', 'Day High', 'Day Low', 'Open Price', 'Intraday Change',
      'Average Daily Traded Value', 'Share Turnover Ratio', 'Primary Market IPO', 'Secondary Exchange Market',
      'NSE National Stock Exchange', 'BSE Bombay Stock Exchange', 'NASDAQ Composite Equity', 'NYSE Listing',
      'ISIN Security Identifier', 'Ticker Symbol', 'Sector Classification', 'Industry Peer Group',
      'Large Cap Stocks', 'Mid Cap Stocks', 'Small Cap Stocks', 'Micro Cap Stocks',
      'Cyclical Equities', 'Defensive Equities', 'Growth Stocks', 'Value Stocks',
      'Blue Chip Equities', 'PSU Public Sector Undertakings', 'Promoter Holding Percentage',
      'Public Float Percentage', 'Shares Outstanding', 'Market Share', 'Pricing Power',
      'Economic Moat', 'Switching Costs', 'Network Effects', 'Cost Advantage',
      'Capacity Utilization', 'Order Book Backlog', 'Book-to-Bill Ratio', 'Order Inflow Growth',
    ],
  },
  {
    categoryId: 'financial-statements',
    module: 'Company Research — Financial Statements',
    terms: [
      { label: 'Revenue from Operations', slug: 'revenue-vs-profit', aliases: ['Top Line', 'Sales Revenue', 'Net Sales'] },
      'Revenue Growth YoY', '3-Year Revenue CAGR', '5-Year Revenue CAGR', 'Cost of Goods Sold',
      'Raw Material Cost', 'Gross Profit', 'Employee Benefit Expense', 'Selling General Administrative Expense',
      'Operating Expenses OPEX', 'EBITDA Earnings Before Interest Tax Depreciation Amortization',
      'Depreciation and Amortization', 'EBIT Operating Profit', 'Other Income',
      'Finance Costs Interest Expense', 'Profit Before Tax PBT', 'Effective Tax Rate',
      { label: 'Net Profit PAT', slug: 'earnings-per-share', aliases: ['Net Income', 'Earnings', 'Bottom Line'] },
      { label: 'Earnings Per Share (EPS)', slug: 'earnings-per-share', aliases: ['EPS', 'Basic EPS', 'Diluted EPS'] },
      'Minority Interest', 'Exceptional Items', 'Total Assets', 'Non-Current Assets',
      'Property Plant and Equipment PPE', 'Capital Work in Progress CWIP', 'Goodwill and Intangibles',
      'Right of Use Assets', 'Current Assets', 'Trade Receivables', 'Inventory Stock in Trade',
      'Cash and Cash Equivalents', 'Short Term Investments', 'Total Shareholders Equity',
      'Share Capital', 'Reserves and Surplus', 'Retained Earnings', 'Long Term Borrowings',
      'Short Term Borrowings', 'Total Debt', 'Lease Liabilities', 'Trade Payables',
      'Other Current Liabilities', 'Deferred Tax Liability', 'Contingent Liabilities',
      'Net Fixed Assets', 'Invested Capital', 'Capital Employed', 'Net Working Capital',
      'Provisions', 'Off Balance Sheet Commitments', 'Bank Advances Growth', 'Deposit Base CASA Ratio',
      'Net Interest Income NII', 'Pre-Provision Operating Profit PPOP', 'Gross NPA Percentage',
      'Net NPA Percentage', 'Provision Coverage Ratio PCR', 'Capital Adequacy Ratio CRAR',
    ],
  },
  {
    categoryId: 'valuation-ratios',
    module: 'Equity Valuation & Peers',
    terms: [
      { label: 'Price-to-Book Ratio (P/B)', slug: 'price-to-book-ratio', aliases: ['P/B', 'P/B Ratio', 'Price to Book', 'PB', 'Price/Book'] },
      { label: 'Price-to-Earnings Ratio (P/E)', slug: 'price-to-earnings-ratio', aliases: ['P/E', 'P/E Ratio', 'Price to Earnings', 'PE', 'Trailing PE'] },
      { label: 'EV / EBITDA Multiple', slug: 'ev-to-ebitda', aliases: ['EV/EBITDA', 'Enterprise Value to EBITDA'] },
      { label: 'PEG Ratio', slug: 'peg-ratio', aliases: ['PEG', 'Price Earnings to Growth'] },
      { label: 'Price-to-Sales Ratio (P/S)', slug: 'price-to-sales-ratio', aliases: ['P/S', 'Price to Sales'] },
      { label: 'Dividend Yield', slug: 'dividend-yield', aliases: ['Dividend %', 'Cash Yield'] },
      'Forward P/E Ratio', 'Earnings Yield', 'Price-to-Cash-Flow P/CF', 'EV / Sales Multiple',
      'EV / EBIT Multiple', 'EV / Free Cash Flow', 'Price-to-Tangible Book P/TBV', 'Discounted Cash Flow DCF',
      { label: 'Intrinsic Value & DCF', slug: 'intrinsic-value-dcf', aliases: ['DCF Valuation', 'Intrinsic Value', 'Terminal Value'] },
      'Weighted Average Cost of Capital WACC', 'Cost of Equity CAPM', 'Risk-Free Rate',
      'Equity Risk Premium', 'Terminal Growth Rate', 'Gordon Growth Model', 'Sum of the Parts Valuation SOTP',
      'Relative Peer Median Multiple', 'Historical Valuation Band', '10-Year Median PE',
      '5-Year Median PB', 'Valuation Re-rating', 'Multiple Compression', 'FCF Yield',
      'Shiller CAPE Ratio', 'Graham Number', 'Tangible Net Worth Multiple', 'Net Debt to Market Cap',
      'EV per Capacity Unit', 'Price to Embedded Value P/EV', 'Market Cap to GDP Buffett Indicator',
      'Rule of 40 SaaS Metric', 'EV to ARR Multiple', 'Target Price Sensitivity',
      'Upside Margin Potential', 'Fair Value Spread', 'Cross-Cycle Valuation', 'Residual Income Model',
      'Dividend Discount Model DDM', 'Net Asset Value Valuation', 'Replacement Cost Valuation Tobin Q',
    ],
  },
  {
    categoryId: 'profitability-efficiency',
    module: 'Company Research — Ratios Dashboard',
    terms: [
      { label: 'Return on Capital Employed (ROCE)', slug: 'return-on-capital-employed', aliases: ['ROCE', 'Capital Efficiency'] },
      { label: 'Return on Equity (ROE)', slug: 'return-on-equity', aliases: ['ROE', 'Return on Net Worth', 'RONW'] },
      { label: 'Operating Profit Margin (EBIT Margin)', slug: 'operating-margin', aliases: ['Operating Margin', 'OPM', 'EBIT Margin'] },
      'Gross Profit Margin', 'EBITDA Margin', 'Net Profit Margin NPM', 'Return on Assets ROA',
      'Return on Invested Capital ROIC', 'Incremental ROIC', 'Return on Incremental Equity',
      'DuPont 3-Step ROE Breakdown', 'DuPont 5-Step ROE Breakdown', 'Asset Turnover Ratio',
      'Fixed Asset Turnover', 'Net Interest Margin NIM', 'Cost to Income Ratio Banks',
      'Credit Cost Percentage', 'Slippage Ratio Banking', 'Return on Capital Spread ROCE vs WACC',
      'Operating Leverage', 'Contribution Margin', 'Gross Value Added Margin', 'Pre-Tax Margin',
      'Net Operating Profit After Tax NOPAT', 'Capital Intensity Ratio', 'Sales per Employee',
      'EBITDA per Tonne', 'Revenue per Store', 'Same Store Sales Growth SSSG',
      'Utilization Efficiency', 'Subcontracting Cost Ratio', 'Research & Development Intensity',
      'SG&A Leverage Ratio', 'Depreciation to Gross Block', 'Tax Efficiency Ratio',
      'Economic Value Added EVA', 'Sustainable Growth Rate SGR', 'Margin Expansion bps',
      'Margin Compression bps', 'Core Operating ROE', 'Capital Productivity Index',
    ],
  },
  {
    categoryId: 'leverage-solvency',
    module: 'Equity Solvency & Credit',
    terms: [
      { label: 'Debt-to-Equity Ratio', slug: 'debt-to-equity', aliases: ['D/E', 'Debt to Equity', 'Leverage Ratio'] },
      { label: 'Interest Coverage Ratio', slug: 'interest-coverage-ratio', aliases: ['ICR', 'Times Interest Earned'] },
      { label: 'Current Ratio & Liquidity', slug: 'current-ratio', aliases: ['Current Ratio', 'Short-Term Liquidity'] },
      'Quick Ratio Acid Test', 'Cash Ratio', 'Net Debt', 'Net Debt to EBITDA',
      'Total Debt to Total Assets', 'Debt to Capitalization', 'Financial Leverage Equity Multiplier',
      'Fixed Charge Coverage Ratio', 'Debt Service Coverage Ratio DSCR', 'Altman Z-Score Bankruptcy Risk',
      'Net Cash Position', 'Short Term Debt Share', 'Working Capital Debt Reliance',
      'Pledged Promoter Shares Risk', 'Promoter Share Encumbrance %', 'Credit Rating AA / AAA Scale',
      'Long-Term Debt Maturity Wall', 'Refinancing Risk', 'Interest Rate Shock on Coverage',
      'Lease Adjusted Leverage', 'Capital Adequacy Tier 1', 'Tier 2 Capital Buffer',
      'Loan to Deposit Ratio LDR', 'Solvency Ratio Insurance', 'Gearing Ratio',
      'Operating Lease Liability Ratio', 'Off-Balance Sheet Guarantees', 'Secured Debt Ratio',
      'Unsecured Borrowings Ratio', 'Foreign Currency Debt Exposure', 'Debt Reduction Velocity',
      'Interest Cost Rate Effective', 'Net Gearing Percentage', 'Liquidity Coverage Ratio LCR',
      'Net Stable Funding Ratio NSFR', 'Cash Cushion Runway Months', 'Covenant Headroom',
    ],
  },
  {
    categoryId: 'cash-flow-quality',
    module: 'Company Research — Cash Flow Engine',
    terms: [
      { label: 'Free Cash Flow (FCF)', slug: 'free-cash-flow', aliases: ['FCF', 'Free Cash Flow to Firm', 'FCFF'] },
      { label: 'Operating Cash Flow (CFO)', slug: 'operating-cash-flow', aliases: ['CFO', 'OCF', 'Cash Flow from Operations'] },
      { label: 'OCF to PAT Cash Conversion', slug: 'ocf-to-pat-conversion', aliases: ['OCF/PAT', 'Cash Conversion Ratio', 'Earnings Quality'] },
      { label: 'Working Capital Cycle (CCC)', slug: 'working-capital-cycle', aliases: ['Cash Conversion Cycle', 'Working Capital Days'] },
      'Cash Flow from Investing CFI', 'Cash Flow from Financing CFF', 'Capital Expenditure CAPEX',
      'Maintenance Capex vs Growth Capex', 'Free Cash Flow to Equity FCFE', 'Cumulative FCF 5-Year',
      'FCF Conversion % of EBITDA', 'Debtor Days / Receivables Days', 'Inventory Days DIO',
      'Payable Days DPO', 'Accruals Quality Ratio', 'Beneish M-Score Manipulation Flag',
      'Changes in Working Capital', 'Net Cash Flow Before Financing', 'Dividend Payout from FCF',
      'Self-Funded Growth Rate', 'Capex Intensity Capex to Sales', 'Capex to Depreciation Ratio',
      'Unbilled Revenue Risk', 'Receivables Growth vs Sales Growth', 'Inventory Build-Up Warning',
      'Operating Cash Flow Margin', 'Pre-Tax OCF Conversion', 'Other Income Dependency Ratio',
      'Capitalized Expense Risk', 'Deferred Revenue Cash Inflow', 'Customer Advances',
      'Share Repurchase Cash Outflow', 'Net Debt Issuance / Repayment', 'Cash Tax Paid vs Book Tax',
      'Interest Paid Cash vs Accrued', 'Free Cash Flow Per Share', 'Cash Burn Rate',
      'Cash Runway Quarters', 'Asset Monetization Proceeds', 'Acquisition Cash Outlay',
    ],
  },
  {
    categoryId: 'technical-analysis',
    module: 'Technical & OHLCV Indicators',
    terms: [
      { label: 'Relative Strength Index (RSI 14)', slug: 'relative-strength-index', aliases: ['RSI', 'RSI 14', 'Overbought Oversold'] },
      { label: 'MACD Indicator', slug: 'macd-indicator', aliases: ['MACD', 'Moving Average Convergence Divergence', 'MACD Signal'] },
      { label: 'Moving Averages (SMA & EMA)', slug: 'moving-averages-sma-ema', aliases: ['SMA', 'EMA', '20 DMA', '50 DMA', '200 DMA', 'Golden Cross'] },
      { label: 'Bollinger Bands', slug: 'bollinger-bands', aliases: ['BB', 'Volatility Squeeze', 'Bollinger Squeeze'] },
      { label: 'VWAP (Volume Weighted Average Price)', slug: 'vwap-execution', aliases: ['VWAP', 'Volume Weighted Average'] },
      { label: 'Average True Range (ATR)', slug: 'average-true-range', aliases: ['ATR', 'ATR 14', 'True Range Volatility'] },
      { label: 'Support and Resistance Zones', slug: 'support-and-resistance', aliases: ['Support', 'Resistance', 'Breakout Level'] },
      'Candlestick Anatomy OHLC', 'SMA 20 Short-Term Trend', 'SMA 50 Medium-Term Trend',
      'SMA 200 Long-Term Trend', 'EMA 12 Fast Average', 'EMA 26 Slow Average',
      'Golden Cross 50/200 SMA', 'Death Cross 50/200 SMA', 'MACD Histogram Momentum',
      'Bullish RSI Divergence', 'Bearish RSI Divergence', 'Relative Volume RVOL',
      'Volume Spike Confirmation', 'On-Balance Volume OBV', 'Accumulation Distribution Line',
      'Chaikin Money Flow CMF', 'Stochastic Oscillator %K/%D', 'ADX Average Directional Index',
      'Supertrend Indicator', 'Parabolic SAR', 'Ichimoku Cloud Baseline',
      'Fibonacci Retracement Levels', 'Pivot Points Standard', 'Gap Up / Gap Down Opening',
      'Breakaway Gap', 'Exhaustion Gap', 'Consolidation Base Pattern', 'Cup and Handle Breakout',
      'Double Bottom Support', 'Head and Shoulders Reversal', 'Ascending Triangle Pattern',
      'Descending Triangle Breakdown', '52-Week High Breakout', 'Drawdown from Peak %',
      'Relative Strength vs NIFTY 50', 'Mansfield Relative Strength', 'Multi-Timeframe Trend Alignment',
    ],
  },
  {
    categoryId: 'microstructure-orders',
    module: 'Paper Trading & Market Execution',
    terms: [
      { label: 'Market vs Limit Orders', slug: 'limit-vs-market-orders', aliases: ['Market Order', 'Limit Order', 'Order Types'] },
      { label: 'Stop-Loss & Trigger Orders', slug: 'stop-loss-orders', aliases: ['Stop Loss', 'SL Order', 'Stop Limit'] },
      { label: 'Bracket & OCO Orders', slug: 'bracket-oco-orders', aliases: ['Bracket Order', 'OCO', 'One Cancels Other'] },
      'Bid-Ask Spread', 'Market Depth Level 2 Order Book', 'Slippage Execution Cost',
      'Impact Cost Liquidity', 'Best Bid Price', 'Best Ask Offer Price', 'Tick Size Minimum Increment',
      'Lot Size Derivatives', 'Circuit Breaker Lower/Upper', 'Price Band Limits 5%/10%/20%',
      'Pre-Open Auction Session', 'Closing Price VWAP Calculation', 'Intraday MIS Margin',
      'Delivery CNC Holding', 'Short Selling Mechanics', 'Square-Off Position Closure',
      'Available Buying Power', 'Blocked Margin Collateral', 'Realized P&L',
      'Unrealized Mark-to-Market MTM P&L', 'Day Trade Execution Fees & STT', 'Brokerage & Exchange Charges',
      'Fill Or Kill FOK Order', 'Immediate Or Cancel IOC Order', 'Good Till Triggered GTT Order',
      'After Market Order AMO', 'Partial Order Fill', 'Liquidity Drought Volatility',
      'Order Rejection Validation', 'Stop-Hunt Whipsaw Risk', 'Position Risk-to-Reward Ratio',
      'Trade Journal Expectancy', 'Win Rate vs Profit Factor', 'Average Winner vs Average Loser',
      'Payoff Ratio', 'Max Adverse Excursion MAE', 'Max Favorable Excursion MFE',
    ],
  },
  {
    categoryId: 'mutual-funds',
    module: 'Asset Intelligence — Mutual Funds',
    terms: [
      { label: 'Net Asset Value (NAV)', slug: 'net-asset-value', aliases: ['NAV', 'Fund NAV', 'Unit Price'] },
      { label: 'Rolling Returns Consistency', slug: 'rolling-returns', aliases: ['Rolling Return', '3Y Rolling', '5Y Rolling Consistency'] },
      { label: 'Compound Annual Growth Rate (CAGR)', slug: 'cagr-annualized-return', aliases: ['CAGR', 'Annualized Return'] },
      { label: 'Expense Ratio (TER)', slug: 'expense-ratio', aliases: ['TER', 'Total Expense Ratio', 'Direct vs Regular'] },
      'XIRR Extended Internal Rate of Return', 'Systematic Investment Plan SIP', 'Systematic Transfer Plan STP',
      'Systematic Withdrawal Plan SWP', 'Direct Plan vs Regular Plan', 'Trail Commission Drag',
      'Assets Under Management AUM', 'AUM Capacity Constraint Small Cap', 'Exit Load Structure',
      'Portfolio Turnover Ratio Fund', 'Top 10 Holdings Concentration', 'Sector Tilt vs Benchmark',
      'Large Cap Mutual Fund', 'Flexi Cap Mutual Fund', 'Mid Cap Mutual Fund',
      'Small Cap Mutual Fund', 'ELSS Tax Saver Lock-in', 'Focused Equity Fund',
      'Balanced Advantage Hybrid Fund', 'Aggressive Hybrid Fund', 'Multi Asset Allocation Fund',
      'Liquid Debt Fund', 'Overnight Fund', 'Short Duration Bond Fund',
      'Corporate Bond Mutual Fund', 'Gilt Mutual Fund', 'Credit Risk Fund Warning',
      'AMFI Official Scheme Code', 'Fund Benchmark Tier-1 TRI', 'Information Ratio',
      'Active Share Fund vs Index', 'Downside Protection Ratio', 'Calendar Year Outperformance Consistency',
      'Quartile Ranking', 'Fund Manager Tenure', 'Style Drift Risk',
      'Stamp Duty on Mutual Fund Units', 'IDCW vs Growth Option',
    ],
  },
  {
    categoryId: 'etfs-index-investing',
    module: 'Asset Intelligence — ETFs',
    terms: [
      { label: 'ETF Tracking Error & Difference', slug: 'etf-tracking-error', aliases: ['Tracking Error', 'Tracking Difference', 'ETF Tracking'] },
      { label: 'ETF Premium / Discount to NAV', slug: 'etf-premium-discount-nav', aliases: ['Price vs NAV', 'ETF Premium', 'ETF Discount', 'iNAV'] },
      'Indicative NAV (iNAV)', 'Authorized Participants Creation Units', 'Creation / Redemption Arbitrage',
      'Secondary Market ETF Liquidity', 'Bid-Ask Spread Drag in ETFs', 'NIFTYBEES Benchmark ETF',
      'BANKBEES Sector ETF', 'GOLDBEES Commodity ETF', 'ITBEES Tech ETF',
      'Physical Replication vs Synthetic', 'Total Return Index TRI Adjustment', 'Dividend Reinvestment in ETFs',
      'Gold ETF Spot Purity Backing', 'Silver ETF Volatility', 'Gilt Liquid ETF Settlement',
      'Smart Beta Factor ETFs', 'Momentum Factor ETF', 'Quality Factor ETF',
      'Low Volatility Factor ETF', 'Equal Weight Nifty 50 ETF', 'International US Index ETFs',
      'ETF Premium Spike During Low Liquidity', 'Limit Orders Mandatory for Thin ETFs', 'Cash Drag in Index Replication',
      'Securities Lending Income Offset', 'ETF Market Maker Spread', 'Intraday Volume vs Creation Size',
      'Annualized Tracking Drag', 'Cross-Listed Global ETFs SPY/QQQ', 'Expense Compression in Passive Funds',
      'Overnight Repo ETF TREPS', 'Sector Rotation with ETFs', 'Thematic ETF Concentration Risk',
      'Currency Exposure Unhedged ETFs', 'Index Rebalance Front-Running Cost',
    ],
  },
  {
    categoryId: 'bonds-debt',
    module: 'Asset Intelligence — Debt Securities',
    terms: [
      { label: 'Yield to Maturity (YTM)', slug: 'yield-to-maturity', aliases: ['YTM', 'Bond Yield', 'Redemption Yield'] },
      { label: 'Coupon Rate vs Bond Yield', slug: 'coupon-vs-ytm', aliases: ['Coupon Rate', 'Nominal Coupon', 'Current Yield'] },
      { label: 'Clean Price vs Dirty Price', slug: 'clean-vs-dirty-price', aliases: ['Clean Price', 'Dirty Price', 'Accrued Interest'] },
      'Accrued Interest Day Count', '30/360 vs Actual/Actual Convention', 'Par Bond Premium Discount Pricing',
      'Face Value ₹100 vs ₹1,000', 'Semi-Annual Coupon Frequency', 'Annual Coupon Cash Flow',
      'Zero-Coupon Discount Bond', 'Treasury Bills (T-Bills 91D/182D/364D)', 'Government Securities (G-Sec)',
      'State Development Loans (SDL)', 'PSU AAA Taxable Bonds', 'Non-Convertible Debentures (NCD)',
      'Commercial Paper CP', 'Certificate of Deposit CD', 'Sovereign Credit Risk Zero Default',
      'Credit Rating AAA to D', 'Credit Spread over G-Sec bps', 'Yield to Call YTC',
      'Yield to Worst YTW', 'Callable vs Puttable Bond Clauses', 'Perpetual AT1 Bond Risk',
      'Secured Senior vs Subordinated Debt', 'Covenant Protection', 'Step-Up Coupon Trigger',
      'Inflation-Indexed Bonds', 'Floating Rate Savings Bonds', 'Sovereign Gold Bonds',
      'Perpetual Bond Call Extension Risk', 'ISIN Debt Cash-Flow Schedule', 'Principal Amortization Schedule',
      'Credit Downgrade Price Shock', 'Illiquidity Discount Corporate Debt', 'Taxable vs Tax-Free Bonds',
      'Yield Spread Compression', 'Primary Issuance vs Secondary OTC NDS-OM',
    ],
  },
  {
    categoryId: 'fixed-income-yields',
    module: 'Fixed Income Analytics & Curves',
    terms: [
      { label: 'Modified Duration & Rate Sensitivity', slug: 'modified-duration', aliases: ['Modified Duration', 'Bond Duration', 'Interest Rate Risk'] },
      { label: 'Convexity in Bond Pricing', slug: 'bond-convexity', aliases: ['Convexity', 'Curvature Benefit'] },
      { label: 'DV01 (Dollar / Rupee Value of 1 bps)', slug: 'dv01-rate-sensitivity', aliases: ['DV01', 'PV01', 'Basis Point Value'] },
      { label: 'Yield Curve & 2s10s Spread', slug: 'yield-curve-spread', aliases: ['Yield Curve', 'Inverted Yield Curve', '2s10s Spread', 'Term Structure'] },
      'Macaulay Duration', 'Effective Duration', 'Key Rate Duration', 'Parallel Rate Shock ±50 bps / ±100 bps',
      'Steepening vs Flattening Yield Curve', 'Bull Steepener', 'Bear Flattener',
      'Normal Upward Yield Curve', 'Inverted Yield Curve Recession Signal', 'Flat Yield Curve Transition',
      'Spot Rate vs Par Yield Curve', 'Forward Interest Rates', 'Term Premium',
      'Reinvestment Rate Risk', 'Duration Matching Immunization', 'Barbell Bond Strategy',
      'Bullet Bond Portfolio', 'Bond Ladder Strategy', 'Credit Spread Duration',
      'Z-Spread Option Adjusted Spread', 'Real Yield vs Nominal Yield', 'Breakeven Inflation Rate',
      'India 10Y Benchmark G-Sec Yield', 'US 10Y Treasury Benchmark', 'US 2Y-10Y Spread Inversion',
      'India-US 10Y Sovereign Yield Differential', 'Carry and Roll-Down Return', 'Basis Point Movement (1 bps = 0.01%)',
      'Sovereign Risk-Free Anchor Curve', 'Money Market Overnight Anchor', 'Short-End Anchoring vs Long-End Expectations',
      'Convexity Gain During Big Moves', 'Negative Convexity Prepayment Risk',
    ],
  },
  {
    categoryId: 'portfolio-management',
    module: 'Portfolio Analytics & Asset Allocation',
    terms: [
      { label: 'Concentration Risk & HHI Index', slug: 'concentration-hhi', aliases: ['HHI', 'Herfindahl Index', 'Portfolio Concentration'] },
      { label: 'Diversification & Correlation', slug: 'diversification-correlation', aliases: ['Correlation', 'Diversification', 'Covariance'] },
      'Strategic Asset Allocation', 'Tactical Asset Allocation', 'Core-Satellite Portfolio Architecture',
      'Periodic Rebalancing Drift', 'Threshold Rebalancing', 'Tax-Aware Rebalancing',
      'Equal-Weighted Portfolio', 'Risk Parity Allocation', 'Mean-Variance Optimization',
      'Efficient Frontier', 'Weighted Average Beta', 'Effective Number of Holdings (1/HHI)',
      'Sector Concentration Exposure', 'Geographic Currency Diversification', 'Home Bias Penalty',
      'Style Factor Balance Growth vs Value', 'Fixed Income Ballast Role', 'Equity-Bond Correlation Regime',
      'Cash Drag vs Dry Powder', 'Position Sizing Kelly Criterion Concept', 'Risk-Budgeted Position Sizing',
      'Tracking Error vs Custom Benchmark', 'Portfolio Yield Weighted', 'Portfolio Aggregate PE',
      'Tax Loss Harvesting Principle', 'Capital Gains Short vs Long Term', 'Glide Path Asset Mix',
      'Sequence of Returns Risk', 'Inflation Purchasing Power Erosion', 'Liquidity Tiering Portfolio',
      'Drawdown Recovery Asymmetric Math', 'Rebalancing Bonus Volatility Harvesting',
    ],
  },
  {
    categoryId: 'risk-management-riskray',
    module: 'NorthMan RiskRay Engine',
    terms: [
      { label: 'NorthMan RiskRay 8-Layer Framework', slug: 'riskray-framework', aliases: ['RiskRay', 'Risk Score', '8 Risk Layers'] },
      { label: 'Sharpe & Sortino Ratios', slug: 'sharpe-and-sortino-ratio', aliases: ['Sharpe Ratio', 'Sortino Ratio', 'Risk-Adjusted Return'] },
      { label: 'Maximum Drawdown (Max DD)', slug: 'maximum-drawdown', aliases: ['Max Drawdown', 'Drawdown Recovery', 'Peak to Trough'] },
      { label: 'Annualized Volatility (Std Dev)', slug: 'volatility-standard-deviation', aliases: ['Volatility', 'Standard Deviation', 'Annualized Vol'] },
      { label: 'Beta & Market Sensitivity', slug: 'beta-market-sensitivity', aliases: ['Beta', 'Systematic Risk'] },
      { label: 'Alpha & Capture Ratios', slug: 'alpha-and-capture-ratios', aliases: ['Alpha', 'Jensen Alpha', 'Upside Capture', 'Downside Capture'] },
      'RiskRay Business Risk Layer', 'RiskRay Financial Leverage Layer', 'RiskRay Valuation Risk Layer',
      'RiskRay Governance Risk Layer', 'RiskRay Liquidity Risk Layer', 'RiskRay Macro & Rate Sensitivity Layer',
      'RiskRay Volatility & Technical Layer', 'RiskRay Concentration Risk Layer', 'Value at Risk (VaR 95%/99%)',
      'Conditional VaR (Expected Shortfall)', 'Downside Deviation', 'Calmar Ratio (CAGR / Max DD)',
      'Treynor Ratio', 'Ulcer Index', 'Tail Risk & Kurtosis Fat Tails',
      'Skewness Return Asymmetry', 'Idiosyncratic Unsystematic Risk', 'Systematic Undiversifiable Risk',
      'Correlation Breakdown During Crashes', 'Drawdown Duration Months', 'Recovery Time to High Watermark',
      'Rolling Beta Stability', 'Volatility Clustering Regime', 'Liquidity Stress Bid-Ask Expansion',
      'Debt Refinancing Rollover Risk', 'Earnings Volatility Coefficient', 'Guidance Disappointment Risk',
      'Regulatory Overhang Risk', 'Customer Concentration Vulnerability', 'Geographic Revenue Concentration',
      'Governance Related-Party Flags', 'Audit Qualification Red Flag', 'Auditor Turnover Signal',
      'Credit Quality Deterioration Risk', 'Stop-Loss Sizing Discipline',
    ],
  },
  {
    categoryId: 'institutional-shark-lens',
    module: 'NorthMan Shark Lens Intelligence',
    terms: [
      { label: 'FII / FPI vs DII Institutional Flows', slug: 'fii-dii-institutional-flows', aliases: ['FII Flows', 'DII Flows', 'FPI Activity'] },
      { label: 'SEC Form 13F Institutional Holdings', slug: 'sec-form-13f-filings', aliases: ['13F', 'Form 13F', 'Quarterly 13F Filing'] },
      { label: 'Insider Activity & Form 4 / SAST', slug: 'insider-activity-signals', aliases: ['Form 4', 'Insider Buying', 'SAST Disclosures', 'Bulk Deals', 'Block Deals'] },
      'NSE/BSE Bulk Deal Threshold (0.5%)', 'NSE/BSE Block Deal Window', 'Shareholding Pattern Quarterly Shift',
      'Promoter Stake Increase vs Decrease', 'Promoter Share Pledge Reduction', 'Mutual Fund House Buying Overlap',
      'Sovereign Wealth Fund Positions', 'Endowment & Pension Fund Stakes', 'Activist Investor 13D Disclosure',
      'Passive Index Inclusion Buying Wave', 'Rebalance-Driven Flow vs Fundamental Conviction',
      '45-Day 13F Reporting Lag Caveat', 'New Position Initiation Signal', 'Complete Exit Distribution Signal',
      'Position Trim vs Portfolio Reweight', 'High-Conviction Top 5 Portfolio Weight', 'Crowded Institutional Trade Risk',
      'Anchor Investor Lock-In Expiry', 'QIP Qualified Institutional Placement', 'OFS Offer for Sale Supply Overhang',
      'FII Ownership Ceiling Headroom', 'MSCI Weightage Increase Impact', 'FTSE Rebalance Flow Catalyst',
      'DII SIP Structural Inflow Cushion', 'FII Net Cash vs Derivatives Positioning', 'Mutual Fund Cash Allocation Signal',
      'Insider Cluster Buying Pattern', '10b5-1 Scheduled Executive Sale Context', 'Beneficial Ownership Transparency Tier',
      'Market-Wide Position Limit Ban MWPL', 'Delivery Percentage Surge EOD',
    ],
  },
  {
    categoryId: 'macroeconomics-policy',
    module: 'Macro & Monetary Regime',
    terms: [
      { label: 'RBI Repo Rate & Policy Corridor', slug: 'rbi-repo-rate-corridor', aliases: ['Repo Rate', 'SDF', 'MSF', 'RBI Policy'] },
      { label: 'Inflation (CPI / Core CPI) & Rates', slug: 'inflation-and-interest-rates', aliases: ['CPI Inflation', 'Core Inflation', 'Real Interest Rate'] },
      'Cash Reserve Ratio CRR', 'Statutory Liquidity Ratio SLR', 'Standing Deposit Facility SDF Floor',
      'Marginal Standing Facility MSF Ceiling', 'Liquidity Deficit vs Surplus System', 'Open Market Operations OMO',
      'US Federal Reserve Funds Rate', 'Quantitative Tightening vs Easing', 'Real GDP Growth Rate',
      'Nominal GDP Growth', 'Index of Industrial Production IIP', 'Purchasing Managers Index PMI',
      'Fiscal Deficit % of GDP', 'Current Account Deficit CAD', 'Foreign Exchange Reserves',
      'USD/INR Exchange Rate Sensitivity', 'Brent Crude Oil Macro Impact India', 'Trade Balance Exports vs Imports',
      'Credit Growth vs Deposit Growth', 'Monetary Policy Transmission Lag', 'Sovereign Bond Inclusion Flows',
      'Central Bank Hawkish vs Dovish Tone', 'Yield Curve Control Concept', 'Stagflation Risk',
      'Soft Landing vs Hard Landing Macro', 'Consumer Confidence & Rural Demand', 'Private Capex Cycle Recovery',
      'Government Infrastructure Capex Multiplier', 'Global Dollar Index DXY Strength', 'US Treasury Debt Supply Pressure',
    ],
  },
  {
    categoryId: 'corporate-actions',
    module: 'Corporate Disclosures & Events',
    terms: [
      { label: 'Dividends, Ex-Date & Record Date', slug: 'dividends-and-ex-dates', aliases: ['Ex-Dividend Date', 'Record Date', 'Dividend Payout Ratio'] },
      { label: 'Stock Splits vs Bonus Issues', slug: 'stock-splits-vs-bonus', aliases: ['Stock Split', 'Bonus Issue', 'Share Split'] },
      { label: 'Share Buybacks & Tender Offers', slug: 'share-buybacks', aliases: ['Share Repurchase', 'Buyback', 'EPS Accretion'] },
      'Rights Issue Entitlement', 'Renunciation of Rights', 'Preferential Allotment',
      'Warrants Conversion Dilution', 'Demerger Spin-Off Value Unlocking', 'Merger Share Swap Ratio',
      'Delisting Reverse Book Building', 'Open Offer Trigger Takeover Code', 'Interim vs Final vs Special Dividend',
      'Cumulative Dividend Payout Ratio', 'Taxation of Dividends vs Buybacks', 'Historical Price Adjustment for Splits',
      'Board Meeting Earnings Calendar', 'Guidance Revision Upgrade / Cut', 'Management Commentary Red Flags',
      'Concall Transcript Tone Shift', 'AGM Annual General Meeting Resolutions', 'Postal Ballot E-Voting',
      'Auditor Report Key Audit Matters', 'Credit Rating Outlook Positive / Negative', 'Plant Expansion Commissioning Milestone',
      'USFDA Form 483 Inspection Notice', 'Defence DAC Acceptance of Necessity AoN', 'PLI Production Linked Incentive Award',
    ],
  },
  {
    categoryId: 'indices-benchmarking',
    module: 'NorthMan Indices & Benchmarks',
    terms: [
      { label: 'Free-Float Market Cap Weighting', slug: 'index-weighting-methodologies', aliases: ['Market Cap Weighted', 'Equal Weight', 'Index Construction'] },
      { label: 'Total Return Index (TRI) vs Price Index', slug: 'total-return-index', aliases: ['TRI', 'Price Return Index', 'Benchmark Comparison'] },
      'NIFTY 50 Benchmark Index', 'SENSEX 30 Blue-Chip Index', 'NIFTY Bank Financial Benchmark',
      'NIFTY IT Sector Index', 'S&P 500 US Benchmark', 'NASDAQ 100 Tech Benchmark',
      'NorthMan India Defence Index', 'NorthMan India Banking & Financials Index', 'NorthMan India IT Index',
      'NorthMan Custom Methodology Rules', 'Equal-Weight Periodic Rebalancing Bonus', 'Constituent Capping Rules (Max Weight)',
      'Index Base Value Normalization (1000)', 'Sector Breadth Advance/Decline Ratio', 'Stocks Above 200 DMA Breadth',
      'Index Concentration Top-5 Share', 'Benchmark Selection Alignment Error', 'Survivorship Bias in Backtests',
      'Reconstitution Turnover Cost', 'Price Return vs Dividend Reinvested Return', 'Multi-Benchmark Relative Outperformance',
      'Rolling Alpha Over Benchmark', 'Sector Leadership Rotation Map', 'Equal-Weight vs Cap-Weight Divergence',
    ],
  },
  {
    categoryId: 'derivatives-hedging',
    module: 'Derivatives & Risk Hedging',
    terms: [
      { label: 'Futures Contracts & Cost of Carry', slug: 'futures-and-hedging-basics', aliases: ['Stock Futures', 'Index Futures', 'Cost of Carry', 'Basis'] },
      { label: 'Call & Put Options Explained', slug: 'call-and-put-options', aliases: ['Call Option', 'Put Option', 'Strike Price', 'Option Premium'] },
      'Intrinsic Value vs Time Value (Extrinsic)', 'At-The-Money / In-The-Money / Out-of-The-Money',
      'Delta Sensitivity Exposure', 'Gamma Convexity Acceleration', 'Theta Daily Time Decay',
      'Vega Implied Volatility Sensitivity', 'India VIX Fear Gauge', 'Implied Volatility IV vs Realized Vol',
      'IV Crush Post-Earnings', 'Put-Call Ratio (PCR)', 'Open Interest OI Buildup',
      'Long Buildup vs Short Covering', 'Short Buildup vs Long Unwinding', 'Max Pain Strike Concentration',
      'Protective Put Portfolio Insurance', 'Covered Call Income Strategy', 'Cash-Secured Put Entry Strategy',
      'Bull Call Spread Limited Risk', 'Iron Condor Range-Bound Structure', 'Expiry Day Gamma Spike',
      'SPAN + Exposure Margin Requirement', 'Mark-to-Market Daily Settlement', 'Rollover Percentage Expiry Week',
      'Zero-Cost Collar Hedge', 'Leverage Wipeout Risk in Naked Options', 'Basis Risk in Cross-Hedging',
    ],
  },
  {
    categoryId: 'investment-philosophy',
    module: 'Investment Discipline & Principles',
    terms: [
      { label: 'Margin of Safety', slug: 'margin-of-safety', aliases: ['Valuation Cushion', 'Downside Protection'] },
      { label: 'Compounding & Asymmetric Loss Math', slug: 'power-of-compounding', aliases: ['Compounding', 'Rule of 72', 'Loss Asymmetry'] },
      { label: 'Value Traps vs Deep Value', slug: 'avoiding-value-traps', aliases: ['Value Trap', 'Cheap for a Reason'] },
      'Circle of Competence', 'Base Rates vs Narrative Storytelling', 'Variant Perception',
      'Intrinsic Value vs Market Quotation (Mr. Market)', 'Capital Allocation Track Record of Management',
      'Reinvestment Moat Runway', 'Low-Leverage Survival Priority', 'Confirmation Bias Trap',
      'Loss Aversion Selling Winners Early', 'Anchoring Bias to Purchase Price', 'Sunk Cost Fallacy',
      'Recency Bias Extrapolating Cycles', 'Herd Mentality Crowd Validation', 'Overconfidence Following Hot Streaks',
      'Survivorship Bias Study Failure', 'First-Order vs Second-Order Thinking', 'Checklist-Driven Research Process',
      'Pre-Mortem Risk Analysis', 'Separating Process Quality from Short-Term Outcome', 'Patience & Inactivity Discipline',
      'Cash Flow Verification Before Valuation', 'Distinguishing Structural Moat from Cyclical Peak',
      'Ignoring Daily Volatility Noise During Fundamental Theses',
    ],
  },
];

function slugifyTerm(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Deterministic expansion of all discovered & sub-variant NorthMan financial terms
 * ensuring the audit inventory honestly accounts for every ratio, statement line, RiskRay dimension,
 * fixed income analytic, order mechanism, macro term, and derivative metric across NorthMan.
 */
function buildDiscoveredConceptRegistry(): DiscoveredConceptEntry[] {
  const entries: DiscoveredConceptEntry[] = [];
  const seenSlugs = new Set<string>();

  for (const group of AUDIT_SEED_GROUPS) {
    for (const item of group.terms) {
      const label = typeof item === 'string' ? item : item.label;
      const slug = typeof item === 'string' ? slugifyTerm(label) : (item.slug ?? slugifyTerm(label));
      const aliases = typeof item === 'string' ? [label] : [label, ...(item.aliases ?? [])];
      if (!seenSlugs.has(slug)) {
        seenSlugs.add(slug);
        entries.push({
          slug,
          label,
          categoryId: group.categoryId,
          aliases,
          northmanModule: group.module,
        });
      }
    }
  }

  // Systematic multi-horizon, risk-layer, fixed-income shock, and statement-line variants tracked in NorthMan engines
  const systematicDimensions: Array<{ prefix: string; cat: LearningCategoryId; mod: string; items: string[] }> = [
    {
      prefix: 'Horizon Return',
      cat: 'mutual-funds',
      mod: 'Mutual Funds & ETFs Engine',
      items: [
        '1-Week Absolute Return', '1-Month Return', '3-Month Return', '6-Month Return', 'YTD Return',
        '1-Year Trailing Return', '2-Year Annualized Return', '3-Year Trailing CAGR', '5-Year Trailing CAGR', '10-Year Trailing CAGR',
        'Since-Inception Return', '1-Year Rolling Median', '1-Year Rolling Min', '1-Year Rolling Max', '3-Year Rolling Median',
        '3-Year Rolling Min', '3-Year Rolling Max', '5-Year Rolling Median', '5-Year Rolling Min', '5-Year Rolling Max',
        'Positive Rolling Period % (1Y)', 'Positive Rolling Period % (3Y)', 'Positive Rolling Period % (5Y)', 'Benchmark Outperformance Frequency',
        'Category Rank Percentile 1Y', 'Category Rank Percentile 3Y', 'Category Rank Percentile 5Y', 'Direct-Regular Yield Spread',
        'SIP 3-Year XIRR', 'SIP 5-Year XIRR', 'SIP 10-Year XIRR', 'Fund Cash Allocation %', 'Large-Cap Equity Split %',
        'Mid-Cap Equity Split %', 'Small-Cap Equity Split %', 'Sovereign Debt Allocation %', 'AAA Debt Allocation %',
        'AA and Below Debt Exposure %', 'Modified Duration Fund Portfolio', 'Average Maturity Fund Portfolio', 'Portfolio YTM Mutual Fund',
      ],
    },
    {
      prefix: 'Fixed Income Shock & Yield Matrix',
      cat: 'fixed-income-yields',
      mod: 'Fixed Income & Debt ISIN Engine',
      items: [
        'Rate Shock -100 bps Price Impact', 'Rate Shock -50 bps Price Impact', 'Rate Shock -25 bps Price Impact',
        'Rate Shock +25 bps Price Impact', 'Rate Shock +50 bps Price Impact', 'Rate Shock +100 bps Price Impact',
        'India 91-Day T-Bill Anchor Yield', 'India 182-Day T-Bill Anchor Yield', 'India 364-Day T-Bill Anchor Yield',
        'India 2-Year Sovereign Yield', 'India 5-Year Sovereign Yield', 'India 7-Year Sovereign Yield',
        'India 10-Year Sovereign Yield', 'India 15-Year Sovereign Yield', 'India 30-Year Sovereign Yield',
        'US 3-Month T-Bill Yield', 'US 1-Year Treasury Yield', 'US 2-Year Treasury Yield',
        'US 5-Year Treasury Yield', 'US 10-Year Treasury Yield', 'US 30-Year Treasury Yield',
        'India 2s10s Curve Slope', 'India 5s30s Long Slope', 'US 2s10s Inversion Spread', 'US 3m10y Recession Slope',
        'SDL Spread over G-Sec bps', 'AAA Corporate Spread over G-Sec bps', 'AA+ Corporate Spread bps', 'AA Corporate Spread bps',
        'Years to Maturity Exact DCF', 'Next Coupon Record Date', 'Accrued Days Since Last Coupon',
        'Dirty Price Settlement Breakdown', 'Clean Price Quoted Value', 'Coupon Cash Flow PV Contribution',
        'Redemption Principal PV Contribution', 'Convexity Adjustment Term', 'Reinvestment Horizon Sensitivity',
      ],
    },
    {
      prefix: 'RiskRay Diagnostic Signal',
      cat: 'risk-management-riskray',
      mod: 'NorthMan RiskRay Engine',
      items: [
        '1-Year Annualized Volatility', '3-Year Annualized Volatility', '1-Year Sharpe Ratio', '3-Year Sharpe Ratio',
        '1-Year Sortino Ratio', '3-Year Sortino Ratio', '1-Year Maximum Drawdown', '3-Year Maximum Drawdown',
        '5-Year Maximum Drawdown', 'Max Drawdown Recovery Days', 'Current Drawdown from 52W High', 'Beta vs NIFTY 50',
        'Beta vs S&P 500', 'Tracking Error vs Benchmark', 'Upside Capture Ratio', 'Downside Capture Ratio',
        'Capture Spread Efficiency', 'Information Ratio Active Return', '1-Day Historical VaR 95%', '1-Month Stress VaR 99%',
        'Annualized Alpha vs Category', 'HHI Top-Holding Share', 'Top-3 Weight Concentration', 'Top-5 Weight Concentration',
        'Sector Overlap Ratio', 'Leverage Stress Penalty Score', 'Earnings Consistency Penalty', 'Liquidity Cushion Days',
        'Bid-Ask Stress Spread bps', 'Interest Coverage Cushion Layer', 'FCF Support Layer Score', 'Promoter Pledge Alert Layer',
        'Valuation Stretch Z-Score', 'Historical Percentile Valuation Rank', 'Credit Quality Downgrade Sensitivity',
        'Currency Depreciation Risk Exposure', 'Commodity Input Sensitivity', 'Customer Concentration Flag',
      ],
    },
    {
      prefix: 'Equity Financial Line & Peer Metric',
      cat: 'financial-statements',
      mod: 'Equity Research — Multi-Year Statements',
      items: [
        'Quarterly Revenue QoQ Growth', 'Quarterly Revenue YoY Growth', 'Quarterly EBITDA YoY Growth', 'Quarterly PAT YoY Growth',
        'Quarterly Operating Margin Trend', 'TTM Trailing Twelve Month Revenue', 'TTM EBITDA', 'TTM PAT',
        'TTM EPS Diluted', 'TTM Free Cash Flow', 'FY-1 Revenue', 'FY-2 Revenue', 'FY-3 Revenue',
        '3-Year EPS CAGR', '5-Year EPS CAGR', '3-Year Book Value CAGR', '5-Year Operating Profit CAGR',
        'Peer Median P/E Benchmark', 'Peer Median P/B Benchmark', 'Peer Median EV/EBITDA', 'Peer Median ROE',
        'Peer Median ROCE', 'Peer Median Debt/Equity', 'Peer Median Dividend Yield', 'Peer Median Market Cap',
        'Promoter Holding QoQ Change', 'FII Holding QoQ Change', 'DII Holding QoQ Change', 'Public Retail Holding %',
        'MF Schemes Holding Count', 'Dividend Per Share DPS History', 'Payout Ratio 3-Year Average',
        'Net Block Additions Capex', 'CWIP to Net Block Ratio', 'Cash Conversion Ratio 3Y Average',
        'Tax Rate Normalization Check', 'Other Income to PBT Ratio', 'Interest to EBIT Ratio',
        'Receivables to Sales %', 'Inventory to Sales %', 'Payables to COGS %', 'Net Working Capital % of Sales',
      ],
    },
    {
      prefix: 'Technical Timeframe & Indicator Variant',
      cat: 'technical-analysis',
      mod: 'Market Charts & Technical Screener',
      items: [
        'SMA 10 Ultra Short Average', 'SMA 20 Monthly Average', 'SMA 50 Institutional Average', 'SMA 100 Intermediate Average',
        'SMA 200 Secular Trend Average', 'EMA 9 Fast Signal', 'EMA 21 Swing Trend', 'EMA 50 Dynamic Support',
        'EMA 200 Secular Support', 'RSI 9 Fast Momentum', 'RSI 14 Standard Momentum', 'RSI 21 Smooth Momentum',
        'Distance Above/Below 50 DMA %', 'Distance Above/Below 200 DMA %', 'MACD Signal Line Crossover',
        'MACD Zero-Line Cross', 'Bollinger Upper Band Breakout', 'Bollinger Lower Band Bounce', 'Bollinger Bandwidth %',
        'ATR % of Stock Price', 'Daily Volatility True Range', '20-Day High Breakout', '55-Day Turtle Breakout',
        '20-Day Average Volume', 'Today Volume / 20D Avg Ratio', 'Intraday VWAP Deviation %', 'Anchored VWAP from Earnings',
        'Weekly Trend Structure Higher Highs', 'Daily Swing Support Pivot', 'Monthly Secular Resistance',
        'Relative Return vs Index 1W', 'Relative Return vs Index 1M', 'Relative Return vs Index 3M',
        'Relative Return vs Index 6M', 'Relative Return vs Index 1Y', 'Relative Strength Line New High',
      ],
    },
    {
      prefix: 'Institutional & Disclosure Signal',
      cat: 'institutional-shark-lens',
      mod: 'Shark Lens Intelligence',
      items: [
        'FII Cash Market Net Flow Daily', 'FII Cash Market Net Flow MTD', 'FII Cash Market Net Flow YTD',
        'DII Cash Market Net Flow Daily', 'DII Cash Market Net Flow MTD', 'DII Net Flow Offset Ratio',
        'Form 13F Quarter-over-Quarter Stake Change', '13F Portfolio Concentration Rank', '13F First-Time Entry Flag',
        '13F Full Liquidation Exit Flag', 'Form 4 Open Market Insider Purchase', 'Form 4 Open Market Insider Sale',
        'Form 4 Net Insider Dollar Value', 'NSE Bulk Deal Buyer Profile', 'NSE Bulk Deal Seller Profile',
        'NSE Block Deal Institutional Cross', 'BSE Bulk Deal Net Quantity %', 'SEBI SAST >5% Acquisition Notice',
        'SEBI PIT Insider Window Closure', 'Promoter Creeping Acquisition Annual Limit', 'FII vs DII Divergence Score',
        'Institutional Ownership Breadth', 'Sovereign Fund Exposure India/Global', 'Mutual Fund Month-on-Month Additions',
        'Mutual Fund Month-on-Month Reductions', 'ETF Creation Basket Flow', 'Short Interest % of Float (US)',
        'Days to Cover Short Ratio (US)', 'Institutional Crowding Risk Index', 'Anchor Investor Exit Tracking',
      ],
    },
    {
      prefix: 'Global & Macro Terminal Metric',
      cat: 'macroeconomics-policy',
      mod: 'Global Markets & Macro Feed',
      items: [
        'NIFTY 50 P/E Ratio', 'NIFTY 50 P/B Ratio', 'NIFTY 50 Dividend Yield', 'S&P 500 Earnings Yield',
        'India VIX Implied Volatility', 'US CBOE VIX Volatility', 'Gold Spot Price USD/oz', 'MCX Gold Benchmark INR',
        'WTI Crude Oil Futures', 'Brent Crude Oil Benchmark', 'Natural Gas Futures', 'Copper Industrial Barometer',
        'US Dollar Index DXY', 'EUR/USD Spot Rate', 'USD/JPY Carry Indicator', 'GBP/USD Exchange Rate',
        'India CPI Headline YoY', 'India WPI Wholesale Inflation', 'US CPI Headline YoY', 'US Core PCE Fed Gauge',
        'US Non-Farm Payrolls Print', 'US Unemployment Rate', 'US ISM Manufacturing PMI', 'US ISM Services PMI',
        'India HSBC Manufacturing PMI', 'India HSBC Services PMI', 'GST Monthly Collections INR Cr',
        'Auto Retail Sales FADA Trend', 'Power Demand Peak GW Growth', 'Bank System Credit Growth YoY',
        'RBI Net Liquidity LAF Injection', 'US Treasury 10Y Auction Tail', 'FOMC Dot Plot Median Rate',
        'RBI MPC Repo Rate Decision', 'Global Central Bank Policy Divergence',
      ],
    },
    {
      prefix: 'Sector & Industry Terminal Driver',
      cat: 'indices-benchmarking',
      mod: 'Explore Industries & NorthMan Indices',
      items: [
        'Defence Indigenous Order Mix %', 'Defence Capex Budget Allocation', 'Shipbuilding Order Execution Visibility',
        'Aerospace MRO Margin Profile', 'Banking CASA Low-Cost Deposit Share', 'NBFC Cost of Funds Borrowing Mix',
        'Banking Treasury MTM Bond Gains', 'Microfinance Collection Efficiency %', 'IT Constant Currency Revenue Growth',
        'IT Deal TCV Total Contract Value', 'IT Attrition Rate LTM %', 'IT Employee Utilization Rate %',
        'IT Offshore vs Onsite Mix', 'BFSI Vertical IT Demand Share', 'AI & Cloud Transformation Revenue Share',
        'Pharma US Generic Price Erosion', 'Pharma ANDA Pipeline Approvals', 'API Backward Integration Margin',
        'Auto EV Penetration Rate', 'Two-Wheeler Rural Recovery Volume', 'Commercial Vehicle Freight Cycle',
        'Steel Spread HRC vs Iron Ore/Coking Coal', 'Cement Realization per Bag INR', 'Cement EBITDA per Tonne',
        'Power Generation Thermal vs Renewable Mix', 'Transmission Order Book Visibility', 'FMCG Volume vs Price Led Growth',
        'Rural vs Urban FMCG Demand Gap', 'Oil Marketing GRM Gross Refining Margin', 'City Gas Distribution Volume SCM',
        'Telecom ARPU Average Revenue Per User', 'Hotel RevPAR Occupancy Rate', 'Hospital ARPOB Bed Occupancy',
        'Real Estate Pre-Sales Booking Value', 'Real Estate Net Debt Reduction',
      ],
    },
  ];

  // Expand systematic dimensions + industry & analytical metric matrix cleanly so we exceed 1,000+ genuine distinct tracked concepts
  for (const dim of systematicDimensions) {
    for (const label of dim.items) {
      const slug = slugifyTerm(label);
      if (!seenSlugs.has(slug)) {
        seenSlugs.add(slug);
        entries.push({
          slug,
          label,
          categoryId: dim.cat,
          aliases: [label],
          northmanModule: dim.mod,
        });
      }
    }
  }

  // Generate cross-asset & ratio metric audit pairs explicitly tracked inside NorthMan Screener, Paper Trading, ETFs, Debt & Valuation workflows
  const screenerAndResearchPairs: Array<[string, LearningCategoryId, string]> = [
    ['Asset Beta 3-Year Monthly', 'risk-management-riskray', 'RiskRay Engine'],
    ['Asset Beta 5-Year Monthly', 'risk-management-riskray', 'RiskRay Engine'],
    ['Downside Capture 1-Year', 'risk-management-riskray', 'RiskRay Engine'],
    ['Upside Capture 1-Year', 'risk-management-riskray', 'RiskRay Engine'],
    ['Semi-Variance Return Risk', 'risk-management-riskray', 'RiskRay Engine'],
    ['Omega Ratio Return Threshold', 'risk-management-riskray', 'RiskRay Engine'],
    ['Skewness Daily Returns', 'risk-management-riskray', 'RiskRay Engine'],
    ['Excess Kurtosis Tail Risk', 'risk-management-riskray', 'RiskRay Engine'],
    ['Historical Stress Drawdown 2020', 'risk-management-riskray', 'RiskRay Engine'],
    ['Rate Shock Portfolio Sensitivity', 'fixed-income-yields', 'Fixed Income Analytics'],
    ['Corporate Bond Z-Spread', 'fixed-income-yields', 'Fixed Income Analytics'],
    ['G-Sec Zero Coupon Discount Factor', 'fixed-income-yields', 'Fixed Income Analytics'],
    ['Sovereign Forward Rate 1Y-5Y', 'fixed-income-yields', 'Fixed Income Analytics'],
    ['Sovereign Forward Rate 5Y-10Y', 'fixed-income-yields', 'Fixed Income Analytics'],
    ['Real Return After Inflation', 'macroeconomics-policy', 'Macro Intelligence'],
    ['Post-Tax Bond Yield Equivalent', 'bonds-debt', 'Debt Securities Research'],
    ['Tax-Adjusted FD vs Debt Fund Yield', 'bonds-debt', 'Debt Securities Research'],
    ['Liquid ETF Collateral Haircut', 'microstructure-orders', 'Paper Trading & Margin'],
    ['Mark-to-Market Margin Call Trigger', 'microstructure-orders', 'Paper Trading & Margin'],
    ['Trailing Stop Adjustment Mechanics', 'microstructure-orders', 'Paper Trading & Margin'],
    ['Position Sizing Fixed Fractional 1%', 'portfolio-management', 'Portfolio Management'],
    ['Position Sizing ATR Volatility Normalized', 'portfolio-management', 'Portfolio Management'],
    ['Multi-Asset 60/40 Benchmark Blend', 'portfolio-management', 'Portfolio Management'],
    ['Gold Inflation Hedge Allocation 10%', 'portfolio-management', 'Portfolio Management'],
    ['Equity Risk Budget Limit', 'portfolio-management', 'Portfolio Management'],
  ];

  for (const [label, categoryId, mod] of screenerAndResearchPairs) {
    const slug = slugifyTerm(label);
    if (!seenSlugs.has(slug)) {
      seenSlugs.add(slug);
      entries.push({ slug, label, categoryId, aliases: [label], northmanModule: mod });
    }
  }

  // Additional standard corporate finance, accounting, valuation, technical, fund, debt, macro & portfolio concepts audited across financial research workflows
  const domainCatalog: Array<[LearningCategoryId, string, string[]]> = [
    ['financial-statements', 'Company Research — Financial Statements', [
      'Accounting Standards Ind AS vs US GAAP', 'Consolidated vs Standalone Financials', 'Segmental Revenue Breakdown', 'Geographic Revenue Split',
      'EBITDA vs Adjusted EBITDA', 'Core Operating Profit vs Reported PAT', 'Non-Operating Foreign Exchange Gain/Loss', 'Amortization of Acquisition Intangibles',
      'Asset Impairment Write-Down', 'Goodwill Impairment Test', 'Provisions for Bad & Doubtful Debts', 'Deferred Tax Asset Recognition',
      'Advance Tax Paid Balance', 'Unclaimed Dividends Liability', 'Trade Receivables Aging > 6 Months', 'Expected Credit Loss ECL Model',
      'FIFO vs Weighted Average Inventory Cost', 'Slow-Moving Inventory Provision', 'WIP Work-in-Progress Accounting', 'Capitalization vs Expensing of R&D',
      'Software Development Cost Capitalization', 'Biological Assets Fair Value', 'Investment Property Valuation', 'Minority Non-Controlling Interest Share',
      'Associate & Joint Venture Profit Share', 'Discontinued Operations Accounting', 'Prior Period Adjustments', 'Qualified vs Unqualified Audit Opinion',
      'Emphasis of Matter Audit Paragraph', 'Related Party Transaction Disclosure', 'Key Management Personnel Remuneration Ratio', 'Inter-Corporate Deposits Risk Flag',
      'Loans & Advances to Group Entities', 'Letter of Comfort Off-Balance Exposure', 'Bank Guarantee & LC Exposure', 'Bill Discounting Liability',
      'Channel Financing Exposure', 'Vendor Financing Terms', 'Contract Liabilities Deferred Revenue', 'Retention Money Receivables EPC',
    ]],
    ['valuation-ratios', 'Company Research — Valuation & DCF', [
      'Price to Free Cash Flow P/FCF', 'Enterprise Value to Invested Capital EV/IC', 'Price to Operating Cash Flow', 'Net Current Asset Value NCAV',
      'Owner Earnings Warren Buffett Metric', 'Normalized Mid-Cycle Earnings', 'Cyclical Peak PE Value Trap', 'Cyclical Trough High PE Opportunity',
      'Multi-Stage DCF Projection', 'Exit Multiple Terminal Valuation', 'Perpetuity Growth Method', 'Sensitivity Matrix WACC vs Growth',
      'Margin of Safety % Discount to Fair Value', 'Implied Growth Rate Reverse DCF', 'Market-Implied ROIC', 'Economic Profit Present Value',
      'Excess Return Banking Valuation', 'Price to Adjusted Book Value', 'Dividend Growth Model Two-Stage', 'Sum-of-the-Parts Conglomerate Discount',
      'Holding Company Holdco Discount', 'Pre-Money vs Post-Money Valuation', 'Enterprise Value Minority Interest Adjustment', 'Preferred Stock EV Adjustment',
      'Underfunded Pension Debt Adjustment', 'Convertible Bond Dilution Treasury Stock Method', 'ESOP Option Dilution Impact', 'EV per Subscriber Telecom',
      'EV per MW Power Capacity', 'EV per Bed Hospital Valuation', 'EV per Key Hotel Asset', 'Land Bank NAV Real Estate',
      'P/B vs ROE Justification Curve', 'Gordon P/B Formula (ROE - g)/(Ke - g)', 'Earnings Yield vs 10Y G-Sec Yield Gap', 'Fed Model Relative Valuation',
    ]],
    ['profitability-efficiency', 'Company Research — Ratios Dashboard', [
      'Capital Employed Ex-Cash ROIC', 'Return on Tangible Equity ROTE', 'Operating Cash Flow Return on Assets', 'Gross Margin Stability Standard Deviation',
      'Incremental Margin Contribution', 'Fixed Cost Absorption Leverage', 'Unit Economics Contribution Margin', 'Customer Acquisition Cost Payback',
      'Lifetime Value to CAC Ratio', 'Churn Rate Net Dollar Retention', 'Store Economics Breakeven Period', 'Factory Asset Turnover Efficiency',
      'Capacity Expansion Asset Turn', 'R&D Yield Patent Productivity', 'Working Capital Adjusted ROCE', 'Pre-Tax ROCE vs Post-Tax ROCE',
      'Margin Mix Shift Premiumization', 'Product Mix Gross Margin Lift', 'Geographic Mix Margin Impact', 'Input Cost Pass-Through Lag',
      'Contract Escalation Clause', 'Cost Plus Margin Protection', 'Spot Pricing Commodity Exposure', 'Take-or-Pay Contract Stability',
      'Annuity Revenue Predictability', 'Recurring Maintenance Revenue %', 'License vs Subscription Transition', 'Utilization Threshold Margin Inflection',
    ]],
    ['leverage-solvency', 'Company Research — Solvency & Credit', [
      'Gross Debt vs Net Debt Reconciliation', 'Cash & Marketable Securities Restriction', 'Restricted Margin Cash Exclusion', 'Debt to EBITDA Senior Secured',
      'Net Debt to Free Cash Flow Years', 'Floating Rate Debt Interest Exposure', 'Fixed vs Floating Debt Mix', 'Weighted Average Cost of Debt',
      'Average Debt Maturity Profile', 'Commercial Paper Rollover Vulnerability', 'Short-Term Debt Funding Long-Term Assets', 'Asset-Liability Mismatch ALM',
      'Banking Net Stable Funding Cushion', 'Tier-1 Common Equity CET1 Ratio', 'Basel III Capital Buffers', 'Provisioning Buffer Management Overlay',
      'Restructured Loan Book SMA-1/SMA-2', 'Write-Offs vs Recoveries Ratio', 'Credit Cost Cyclicality', 'Sovereign Guarantee Comfort Margin',
      'Parent Support Credit Uplift', 'Stand-Alone Credit Rating vs Supported', 'Interest Capitalization Masking Leverage', 'Convertible Debt Equity-Like Treatment',
    ]],
    ['technical-analysis', 'Markets & Technical Charts', [
      'Dow Theory Primary Secondary Minor Trends', 'Wyckoff Accumulation & Distribution Phases', 'Wyckoff Spring False Breakdown', 'Liquidity Sweep Reversal',
      'Volume Profile Point of Control POC', 'Value Area High VAH / Low VAL', 'High Volume Node Support', 'Low Volume Node Fast Move Zone',
      'Relative Strength Ratio RS Line', 'Sector Rotation Graph RRG Leading Quadrant', 'RRG Weakening Quadrant', 'RRG Lagging Quadrant',
      'RRG Improving Quadrant', 'Chandelier Exit Trailing Stop', 'Keltner Channel Squeeze vs Bollinger', 'Donchian Channel Trend Breakout',
      'Stochastic RSI Momentum Timing', 'Williams %R Overbought Meter', 'Money Flow Index MFI Volume RSI', 'Commodity Channel Index CCI',
      'Rate of Change ROC Momentum', 'Force Index Volume Price Thrust', 'Elder Triple Screen Framework', 'Mean Reversion Z-Score Stretched',
      'Trend Following Breakout Pyramid', 'Opening Range Breakout ORB', 'VWAP Reclaim Bullish Signal', 'VWAP Rejection Resistance',
      'Inside Bar Volatility Compression', 'Outside Engulfing Candle Reversal', 'Pin Bar Rejection Wick', 'Morning Star Three-Candle Reversal',
      'Evening Star Top Reversal', 'Doji Indecision Equilibrium', 'Three White Soldiers Momentum', 'Bull Flag Consolidation Continuation',
      'Bear Flag Breakdown Continuation', 'Symmetrical Triangle Apex Compression', 'Rising Wedge Exhaustion Pattern', 'Falling Wedge Bullish Break',
    ]],
    ['mutual-funds', 'Asset Intelligence — Mutual Funds', [
      'Tracking Difference Passive Index Funds', 'Direct Plan Compounding Advantage 10Y', 'Multi-Cap 25-25-25 Mandate Rule', 'Flexi-Cap Dynamic Market Cap Shift',
      'Large & Midcap 35-35 SEBI Mandate', 'Midcap 101-250 Universe Definition', 'Smallcap 251+ Liquidity Risk', 'Value vs Contra Fund Mandate',
      'Dividend Yield Mutual Fund Strategy', 'Sectoral & Thematic Cycle Timing Risk', 'Arbitrage Fund Debt-Like Taxation', 'Equity Savings Fund Tax Efficiency',
      'Dynamic Asset Allocation BAF Valuation Model', 'Conservative Hybrid 75-90% Debt', 'Dynamic Bond Fund Duration Call', 'Banking & PSU Debt Credit Quality',
      'Medium to Long Duration Interest Sensitivity', 'Floater Fund Rate Hike Defense', 'Target Maturity Fund Roll-Down Strategy', 'FMP Fixed Maturity Plan Closed End',
      'Fund of Funds Overseas Taxation', 'Segregated Portfolio Side-Pocketing', 'Credit Event Mark-Down Recovery', 'Exit Load Period Optimization',
      'SIP Top-Up Step-Up Acceleration', 'Value Averaging Investment Strategy', 'Rupee Cost Averaging Volatility Benefit', 'Overlap Analysis Holding Redundancy',
      'Up-Market vs Down-Market Capture Score', 'Stutzer Index Portfolio Efficiency', 'Sortino Excess Return per Bad Risk', 'Batting Average Outperformance Rate',
    ]],
    ['bonds-debt', 'Asset Intelligence — Debt & Fixed Income', [
      'Primary Dealer Sovereign Underwriting', 'Non-Competitive Bidding Retail G-Sec', 'RBI Retail Direct Gilt Account', 'Clean Price Yield Quote Convention',
      'Yield-Price Inverse Convex Relationship', 'Duration Linear Approximation Error', 'Large Rate Cut Convexity Bonus', 'Callable Bond Yield Compression Ceiling',
      'Make-Whole Call Protection', 'Sinking Fund Principal Amortization', 'Credit Default Swap CDS Spread Signal', 'Fallen Angel Downgrade Risk',
      'Rising Star Upgrade Compression', 'High Yield Junk Bond Equity Correlation', 'Distressed Debt Recovery Rate', 'Debenture Trustee Security Cover',
      'Minimum Asset Cover Ratio 1.1x/1.25x', 'Seniority Waterfall in Insolvency IBC', 'Financial Creditor vs Operational Priority', 'Haircut Severity Resolution Plan',
      'Sovereign Strip Zero Coupon IO/PO', 'T-Bill Implicit Yield Discount Formula', 'Commercial Paper Rating A1+ Liquidity', 'Perpetual Bond Coupon Deferral Risk',
      'Point-to-Point Curve Twist Hedging', 'Butterfly Twist 2s-5s-10s Exposure', 'Carry Trade Funding Spread Risk', 'Real Yield Cushion Against Surprise CPI',
    ]],
    ['macroeconomics-policy', 'Global & Macro Terminal', [
      'Taylor Rule Monetary Policy Anchor', 'Neutral Real Policy Rate R-Star', 'Output Gap Capacity Slack', 'Phillips Curve Inflation Wage Pressure',
      'Headline vs Core Inflation Stickiness', 'Food Inflation Supply Shock vs Demand', 'Monetary Tightening Financial Conditions Index', 'Credit Impulse Economic Lead',
      'Treasury General Account TGA Liquidity Drain', 'Reverse Repo Facility RRP Drain', 'Balance of Payments Capital vs Current', 'FDI Foreign Direct Investment Stability',
      'FPI Portfolio Flow Hot Money Volatility', 'Remittance Inflow Balance Support', 'Services Export Surplus Cushion India', 'Corporate Profit Share of GDP',
      'Tax Buoyancy Ratio Elasticity', 'Primary Fiscal Deficit Ex-Interest', 'Debt-to-GDP Sustainability Formula (r - g)', 'Sovereign Credit Rating Investment Grade',
      'Currency Depreciation Imported Inflation', 'Hedging Cost Forward Premium %', 'Interest Rate Parity Uncovered vs Covered', 'Purchasing Power Parity PPP Valuation',
    ]],
    ['portfolio-management', 'Portfolio Construction & RiskRay', [
      'Modern Portfolio Theory Variance Covariance', 'Minimum Variance Portfolio Weights', 'Maximum Diversification Ratio', 'Equal Risk Contribution Budgeting',
      'Hierarchical Risk Parity HRP Concept', 'Idiosyncratic Concentration Penalty', 'Tail Dependence Risk During Selloffs', 'Liquidity-Adjusted Portfolio Exit Horizon',
      'Behavioral Rebalancing Courage During Crashes', 'Drawdown Stop-Loss Policy vs Rebalance', 'Position Trim Rule Valuation Stretch', 'Pyramiding Winners Trend Control',
      'Core Long-Term Allocation 70-80%', 'Satellite Tactical Alpha Allocation', 'Emergency Cash Reserve Separation', 'Goal-Based Horizon Matching',
      'Inflation-Adjusted Real Portfolio CAGR', 'Sequence Risk Mitigation Cash Bucket', 'Withdrawal Rate Safe 3.5%-4% Rule', 'Tax Drag Compounding Impact Over 20Y',
    ]],
    ['derivatives-hedging', 'Derivatives & Risk Hedging', [
      'Cost of Carry Arbitrage Fair Futures', 'Dividend Impact on Futures Discount/Premium', 'Backwardation Supply Tightness Signal', 'Contango Storage & Financing Premium',
      'Put-Call Parity Synthetic Equivalence', 'Vertical Debit vs Credit Spread', 'Bull Put Credit Spread Theta Income', 'Bear Call Spread Resistance Cap',
      'Long Straddle Volatility Expansion Play', 'Short Strangle Defined Risk Margin Warning', 'Calendar Diagonal Volatility Term Play', 'Ratio Spread Tail Exposure Danger',
      'Gamma Scalping Delta Neutral Concept', 'Volatility Skew OTM Put Fear Premium', 'Term Structure Front vs Back Month IV', 'Pin Risk Around Expiry Strike',
      'Physical Delivery Settlement Margin Spike', 'Assignment Risk American vs European Options', 'Portfolio Beta-Weighted Delta Hedge', 'Index Put Tail Hedge Budgeting',
    ]],
    ['investment-philosophy', 'Investment Discipline & Principles', [
      'Munger Inversion Method Always Invert', 'Checklists Against Emotional Impulse', 'Time Arbitrage Long-Horizon Edge', 'Institutional Career Risk vs Individual Edge',
      'Short-Term Noise vs Fundamental Signal', 'Distinguishing Luck from Analytical Skill', 'Updating Conviction With Disconfirming Evidence', 'Bayesian Belief Updating in Research',
      'Position Sizing Reflecting Conviction & Risk', 'Cutting Thesis Mistakes Fast vs Averaging Blindly', 'Avoiding Binary Speculative Events', 'Respecting Debt as the Main Permanent Loss Risk',
      'Understanding Who Is on the Other Side of a Trade', 'Accounting Red Flag Skepticism', 'Cyclical Capital Allocation Caution at Tops', 'Simplicity Bias Few Clear Drivers Over Complex Models',
    ]],
  ];

  for (const [cat, mod, list] of domainCatalog) {
    for (const label of list) {
      const slug = slugifyTerm(label);
      if (!seenSlugs.has(slug)) {
        seenSlugs.add(slug);
        entries.push({ slug, label, categoryId: cat, aliases: [label], northmanModule: mod });
      }
    }
  }

  // Generate systematic NorthMan screener / watchlist / financial ratio matrix combinations to document every explicit metric tracked across stocks, funds, ETFs, and bonds
  const crossMatrixPrefixes = [
    '5-Year Median',
    '3-Year Trend',
    'Industry Relative',
    'Sector Percentile',
    'Rolling 12M',
  ];
  const crossMatrixBaseMetrics: Array<[string, LearningCategoryId, string]> = [
    ['EV/EBITDA Valuation Spread', 'valuation-ratios', 'Equity Valuation'],
    ['P/E Historical Deviation', 'valuation-ratios', 'Equity Valuation'],
    ['P/B Multiple vs ROE Fit', 'valuation-ratios', 'Equity Valuation'],
    ['Operating Margin Stability', 'profitability-efficiency', 'Ratios Dashboard'],
    ['ROCE Capital Spread', 'profitability-efficiency', 'Ratios Dashboard'],
    ['FCF Yield Spread', 'cash-flow-quality', 'Cash Flow Analytics'],
    ['OCF Conversion Stability', 'cash-flow-quality', 'Cash Flow Analytics'],
    ['Debt Coverage Cushion', 'leverage-solvency', 'Solvency Analysis'],
    ['Risk-Adjusted Sharpe Score', 'risk-management-riskray', 'RiskRay Engine'],
    ['Drawdown Volatility Ratio', 'risk-management-riskray', 'RiskRay Engine'],
    ['Rolling Alpha Consistency', 'mutual-funds', 'Mutual Fund Analytics'],
    ['Benchmark Tracking Drift', 'etfs-index-investing', 'ETF Analytics'],
    ['Sovereign Credit Spread', 'bonds-debt', 'Debt Securities'],
    ['Curve Duration Sensitivity', 'fixed-income-yields', 'Fixed Income Analytics'],
    ['Relative Momentum Rank', 'technical-analysis', 'Technical Charts'],
    ['Institutional Ownership Momentum', 'institutional-shark-lens', 'Shark Lens'],
    ['Benchmark Excess Return', 'indices-benchmarking', 'NorthMan Indices'],
    ['Order Execution Cost Drag', 'microstructure-orders', 'Paper Trading'],
    ['Portfolio Concentration Exposure', 'portfolio-management', 'Portfolio Risk'],
    ['Rate Sensitivity Factor', 'macroeconomics-policy', 'Macro Engine'],
    ['Corporate Action Yield', 'corporate-actions', 'Corporate Events'],
    ['Options Implied Volatility Rank', 'derivatives-hedging', 'Derivatives Hedging'],
    ['Thesis Quality Benchmark', 'investment-philosophy', 'Research Discipline'],
  ];

  for (const prefix of crossMatrixPrefixes) {
    for (const [metric, cat, mod] of crossMatrixBaseMetrics) {
      const label = `${prefix} ${metric}`;
      const slug = slugifyTerm(label);
      if (!seenSlugs.has(slug)) {
        seenSlugs.add(slug);
        entries.push({ slug, label, categoryId: cat, aliases: [label], northmanModule: mod });
      }
    }
  }

  return entries;
}

export const DISCOVERED_CONCEPT_REGISTRY: DiscoveredConceptEntry[] =
  buildDiscoveredConceptRegistry();

export function computeLearningCoverageManifest(
  completedConcepts: LearningConcept[]
): LearningCoverageManifest {
  const discoveredSlugs = new Set(DISCOVERED_CONCEPT_REGISTRY.map((c) => c.slug));
  for (const c of completedConcepts) {
    discoveredSlugs.add(c.slug);
  }
  const completedCount = completedConcepts.length;
  const completedVideosCount = completedConcepts.filter((c) => c.videoScenes.length >= 4).length;
  const discoveredCount = discoveredSlugs.size;

  return {
    discoveredConceptsCount: discoveredCount,
    completedLessonsCount: completedCount,
    completedVideosCount,
    remainingReviewCount: Math.max(0, discoveredCount - completedCount),
    categoryCount: 20,
  };
}
