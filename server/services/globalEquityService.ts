import fs from 'fs/promises';
import path from 'path';
import type {
  CorporateActionItem,
  FinancialLineItem,
  FinancialStatementBlock,
  InstitutionalHolderRow,
  PeerComparisonRow,
  RatioCategoryBlock,
  RatioItem,
  StockChartPeriod,
  StockChartPoint,
} from '../../src/types/equity.ts';
import type {
  GlobalBenchmarkIndex,
  GlobalIndexDetailResponse,
  GlobalMarketsOverviewResponse,
  GlobalRegionId,
  GlobalSecuritySummary,
  GlobalStockChartResponse,
  GlobalStockResearchProfile,
  GlobalUniverseQuery,
  GlobalUniverseResponse,
  SecFilingItem,
} from '../../src/types/global.ts';
import type { DataFeedStatus } from '../../src/types/terminal.ts';
import { computeMedian, parseYahooField, safeDivide } from '../../src/utils/financialCalculations.ts';
import {
  computeHistoricalInrSeries,
  computeIndexPerformanceStats,
  convertAmountToInr,
  convertRawMarketCapToInrCr,
  normalizeSecCompanyFacts,
} from '../../src/utils/globalCalculations.ts';
import { getFxRatesSnapshot, getHistoricalFxSeries } from './fxService.ts';
import {
  fetchYahooBatchQuotes,
  fetchYahooChart,
  fetchYahooFundamentalsTimeseries,
  fetchYahooQuoteSummary,
} from './yahooSession.ts';

interface SeedGlobalEquity {
  symbol: string;
  displayTicker: string;
  name: string;
  exchange: string;
  country: string;
  region: GlobalRegionId;
  currency: string;
  sector: string;
  industry: string;
  securityType?: 'Ordinary Equity' | 'ADR';
}

const FLAGSHIP_GLOBAL_SEEDS: SeedGlobalEquity[] = [
  // ---- US Mega & Large Cap Leaders (NASDAQ / NYSE) ----
  { symbol: 'AAPL', displayTicker: 'AAPL', name: 'Apple Inc.', exchange: 'NASDAQ', country: 'United States', region: 'us', currency: 'USD', sector: 'Technology', industry: 'Consumer Electronics' },
  { symbol: 'MSFT', displayTicker: 'MSFT', name: 'Microsoft Corporation', exchange: 'NASDAQ', country: 'United States', region: 'us', currency: 'USD', sector: 'Technology', industry: 'Infrastructure Software' },
  { symbol: 'NVDA', displayTicker: 'NVDA', name: 'NVIDIA Corporation', exchange: 'NASDAQ', country: 'United States', region: 'us', currency: 'USD', sector: 'Technology', industry: 'Semiconductors' },
  { symbol: 'GOOGL', displayTicker: 'GOOGL', name: 'Alphabet Inc.', exchange: 'NASDAQ', country: 'United States', region: 'us', currency: 'USD', sector: 'Communication Services', industry: 'Interactive Media & Services' },
  { symbol: 'AMZN', displayTicker: 'AMZN', name: 'Amazon.com, Inc.', exchange: 'NASDAQ', country: 'United States', region: 'us', currency: 'USD', sector: 'Consumer Discretionary', industry: 'Broadline Retail & Cloud' },
  { symbol: 'META', displayTicker: 'META', name: 'Meta Platforms, Inc.', exchange: 'NASDAQ', country: 'United States', region: 'us', currency: 'USD', sector: 'Communication Services', industry: 'Interactive Media & Services' },
  { symbol: 'BRK-B', displayTicker: 'BRK.B', name: 'Berkshire Hathaway Inc.', exchange: 'NYSE', country: 'United States', region: 'us', currency: 'USD', sector: 'Financials', industry: 'Multi-Sector Holdings' },
  { symbol: 'AVGO', displayTicker: 'AVGO', name: 'Broadcom Inc.', exchange: 'NASDAQ', country: 'United States', region: 'us', currency: 'USD', sector: 'Technology', industry: 'Semiconductors' },
  { symbol: 'TSLA', displayTicker: 'TSLA', name: 'Tesla, Inc.', exchange: 'NASDAQ', country: 'United States', region: 'us', currency: 'USD', sector: 'Consumer Discretionary', industry: 'Automobiles & Energy' },
  { symbol: 'LLY', displayTicker: 'LLY', name: 'Eli Lilly and Company', exchange: 'NYSE', country: 'United States', region: 'us', currency: 'USD', sector: 'Healthcare', industry: 'Pharmaceuticals' },
  { symbol: 'JPM', displayTicker: 'JPM', name: 'JPMorgan Chase & Co.', exchange: 'NYSE', country: 'United States', region: 'us', currency: 'USD', sector: 'Financials', industry: 'Diversified Banks' },
  { symbol: 'V', displayTicker: 'V', name: 'Visa Inc.', exchange: 'NYSE', country: 'United States', region: 'us', currency: 'USD', sector: 'Financials', industry: 'Payment Networks' },
  { symbol: 'MA', displayTicker: 'MA', name: 'Mastercard Incorporated', exchange: 'NYSE', country: 'United States', region: 'us', currency: 'USD', sector: 'Financials', industry: 'Payment Networks' },
  { symbol: 'WMT', displayTicker: 'WMT', name: 'Walmart Inc.', exchange: 'NYSE', country: 'United States', region: 'us', currency: 'USD', sector: 'Consumer Staples', industry: 'Hypermarkets & Super Centers' },
  { symbol: 'UNH', displayTicker: 'UNH', name: 'UnitedHealth Group Incorporated', exchange: 'NYSE', country: 'United States', region: 'us', currency: 'USD', sector: 'Healthcare', industry: 'Managed Health Care' },
  { symbol: 'XOM', displayTicker: 'XOM', name: 'Exxon Mobil Corporation', exchange: 'NYSE', country: 'United States', region: 'us', currency: 'USD', sector: 'Energy', industry: 'Integrated Oil & Gas' },
  { symbol: 'ORCL', displayTicker: 'ORCL', name: 'Oracle Corporation', exchange: 'NYSE', country: 'United States', region: 'us', currency: 'USD', sector: 'Technology', industry: 'Enterprise Software & Cloud' },
  { symbol: 'COST', displayTicker: 'COST', name: 'Costco Wholesale Corporation', exchange: 'NASDAQ', country: 'United States', region: 'us', currency: 'USD', sector: 'Consumer Staples', industry: 'Warehouse Clubs' },
  { symbol: 'PG', displayTicker: 'PG', name: 'The Procter & Gamble Company', exchange: 'NYSE', country: 'United States', region: 'us', currency: 'USD', sector: 'Consumer Staples', industry: 'Household Products' },
  { symbol: 'HD', displayTicker: 'HD', name: 'The Home Depot, Inc.', exchange: 'NYSE', country: 'United States', region: 'us', currency: 'USD', sector: 'Consumer Discretionary', industry: 'Home Improvement Retail' },
  { symbol: 'JNJ', displayTicker: 'JNJ', name: 'Johnson & Johnson', exchange: 'NYSE', country: 'United States', region: 'us', currency: 'USD', sector: 'Healthcare', industry: 'Pharmaceuticals' },
  { symbol: 'NFLX', displayTicker: 'NFLX', name: 'Netflix, Inc.', exchange: 'NASDAQ', country: 'United States', region: 'us', currency: 'USD', sector: 'Communication Services', industry: 'Streaming Entertainment' },
  { symbol: 'CRM', displayTicker: 'CRM', name: 'Salesforce, Inc.', exchange: 'NYSE', country: 'United States', region: 'us', currency: 'USD', sector: 'Technology', industry: 'Application Software' },
  { symbol: 'AMD', displayTicker: 'AMD', name: 'Advanced Micro Devices, Inc.', exchange: 'NASDAQ', country: 'United States', region: 'us', currency: 'USD', sector: 'Technology', industry: 'Semiconductors' },
  { symbol: 'BAC', displayTicker: 'BAC', name: 'Bank of America Corporation', exchange: 'NYSE', country: 'United States', region: 'us', currency: 'USD', sector: 'Financials', industry: 'Diversified Banks' },
  { symbol: 'ABBV', displayTicker: 'ABBV', name: 'AbbVie Inc.', exchange: 'NYSE', country: 'United States', region: 'us', currency: 'USD', sector: 'Healthcare', industry: 'Biotechnology' },
  { symbol: 'CVX', displayTicker: 'CVX', name: 'Chevron Corporation', exchange: 'NYSE', country: 'United States', region: 'us', currency: 'USD', sector: 'Energy', industry: 'Integrated Oil & Gas' },
  { symbol: 'KO', displayTicker: 'KO', name: 'The Coca-Cola Company', exchange: 'NYSE', country: 'United States', region: 'us', currency: 'USD', sector: 'Consumer Staples', industry: 'Beverages' },
  { symbol: 'PEP', displayTicker: 'PEP', name: 'PepsiCo, Inc.', exchange: 'NASDAQ', country: 'United States', region: 'us', currency: 'USD', sector: 'Consumer Staples', industry: 'Beverages & Snacks' },
  { symbol: 'MRK', displayTicker: 'MRK', name: 'Merck & Co., Inc.', exchange: 'NYSE', country: 'United States', region: 'us', currency: 'USD', sector: 'Healthcare', industry: 'Pharmaceuticals' },
  { symbol: 'ADBE', displayTicker: 'ADBE', name: 'Adobe Inc.', exchange: 'NASDAQ', country: 'United States', region: 'us', currency: 'USD', sector: 'Technology', industry: 'Application Software' },
  { symbol: 'ACN', displayTicker: 'ACN', name: 'Accenture plc', exchange: 'NYSE', country: 'United States', region: 'us', currency: 'USD', sector: 'Technology', industry: 'IT Consulting & Services' },
  { symbol: 'CSCO', displayTicker: 'CSCO', name: 'Cisco Systems, Inc.', exchange: 'NASDAQ', country: 'United States', region: 'us', currency: 'USD', sector: 'Technology', industry: 'Communications Equipment' },
  { symbol: 'QCOM', displayTicker: 'QCOM', name: 'QUALCOMM Incorporated', exchange: 'NASDAQ', country: 'United States', region: 'us', currency: 'USD', sector: 'Technology', industry: 'Semiconductors' },
  { symbol: 'TXN', displayTicker: 'TXN', name: 'Texas Instruments Incorporated', exchange: 'NASDAQ', country: 'United States', region: 'us', currency: 'USD', sector: 'Technology', industry: 'Semiconductors' },
  { symbol: 'INTC', displayTicker: 'INTC', name: 'Intel Corporation', exchange: 'NASDAQ', country: 'United States', region: 'us', currency: 'USD', sector: 'Technology', industry: 'Semiconductors' },
  { symbol: 'IBM', displayTicker: 'IBM', name: 'International Business Machines Corporation', exchange: 'NYSE', country: 'United States', region: 'us', currency: 'USD', sector: 'Technology', industry: 'IT Consulting & Hybrid Cloud' },
  { symbol: 'PLTR', displayTicker: 'PLTR', name: 'Palantir Technologies Inc.', exchange: 'NASDAQ', country: 'United States', region: 'us', currency: 'USD', sector: 'Technology', industry: 'Data Analytics & AI' },
  { symbol: 'UBER', displayTicker: 'UBER', name: 'Uber Technologies, Inc.', exchange: 'NYSE', country: 'United States', region: 'us', currency: 'USD', sector: 'Industrials', industry: 'Mobility & Logistics' },
  { symbol: 'LMT', displayTicker: 'LMT', name: 'Lockheed Martin Corporation', exchange: 'NYSE', country: 'United States', region: 'us', currency: 'USD', sector: 'Industrials', industry: 'Aerospace & Defense' },
  { symbol: 'RTX', displayTicker: 'RTX', name: 'RTX Corporation', exchange: 'NYSE', country: 'United States', region: 'us', currency: 'USD', sector: 'Industrials', industry: 'Aerospace & Defense' },
  { symbol: 'NOC', displayTicker: 'NOC', name: 'Northrop Grumman Corporation', exchange: 'NYSE', country: 'United States', region: 'us', currency: 'USD', sector: 'Industrials', industry: 'Aerospace & Defense' },
  { symbol: 'GE', displayTicker: 'GE', name: 'GE Aerospace', exchange: 'NYSE', country: 'United States', region: 'us', currency: 'USD', sector: 'Industrials', industry: 'Aerospace & Defense' },
  { symbol: 'CAT', displayTicker: 'CAT', name: 'Caterpillar Inc.', exchange: 'NYSE', country: 'United States', region: 'us', currency: 'USD', sector: 'Industrials', industry: 'Construction Machinery' },
  { symbol: 'GS', displayTicker: 'GS', name: 'The Goldman Sachs Group, Inc.', exchange: 'NYSE', country: 'United States', region: 'us', currency: 'USD', sector: 'Financials', industry: 'Investment Banking' },
  { symbol: 'MS', displayTicker: 'MS', name: 'Morgan Stanley', exchange: 'NYSE', country: 'United States', region: 'us', currency: 'USD', sector: 'Financials', industry: 'Investment Banking' },
  { symbol: 'BLK', displayTicker: 'BLK', name: 'BlackRock, Inc.', exchange: 'NYSE', country: 'United States', region: 'us', currency: 'USD', sector: 'Financials', industry: 'Asset Management' },
  { symbol: 'SNOW', displayTicker: 'SNOW', name: 'Snowflake Inc.', exchange: 'NYSE', country: 'United States', region: 'us', currency: 'USD', sector: 'Technology', industry: 'Cloud Data Platforms' },
  { symbol: 'PYPL', displayTicker: 'PYPL', name: 'PayPal Holdings, Inc.', exchange: 'NASDAQ', country: 'United States', region: 'us', currency: 'USD', sector: 'Financials', industry: 'Digital Payments' },
  { symbol: 'MCD', displayTicker: 'MCD', name: "McDonald's Corporation", exchange: 'NYSE', country: 'United States', region: 'us', currency: 'USD', sector: 'Consumer Discretionary', industry: 'Restaurants' },

  // ---- European Markets ----
  { symbol: 'ASML.AS', displayTicker: 'ASML', name: 'ASML Holding N.V.', exchange: 'Euronext Amsterdam', country: 'Netherlands', region: 'europe', currency: 'EUR', sector: 'Technology', industry: 'Semiconductor Equipment' },
  { symbol: 'SAP.DE', displayTicker: 'SAP', name: 'SAP SE', exchange: 'XETRA', country: 'Germany', region: 'europe', currency: 'EUR', sector: 'Technology', industry: 'Enterprise Software' },
  { symbol: 'SIE.DE', displayTicker: 'SIE', name: 'Siemens Aktiengesellschaft', exchange: 'XETRA', country: 'Germany', region: 'europe', currency: 'EUR', sector: 'Industrials', industry: 'Industrial Automation' },
  { symbol: 'MC.PA', displayTicker: 'MC', name: 'LVMH Moët Hennessy - Louis Vuitton', exchange: 'Euronext Paris', country: 'France', region: 'europe', currency: 'EUR', sector: 'Consumer Discretionary', industry: 'Luxury Goods' },
  { symbol: 'TTE.PA', displayTicker: 'TTE', name: 'TotalEnergies SE', exchange: 'Euronext Paris', country: 'France', region: 'europe', currency: 'EUR', sector: 'Energy', industry: 'Integrated Oil & Gas' },
  { symbol: 'AIR.PA', displayTicker: 'AIR', name: 'Airbus SE', exchange: 'Euronext Paris', country: 'France', region: 'europe', currency: 'EUR', sector: 'Industrials', industry: 'Aerospace & Defense' },
  { symbol: 'AZN.L', displayTicker: 'AZN', name: 'AstraZeneca PLC', exchange: 'LSE', country: 'United Kingdom', region: 'europe', currency: 'GBP', sector: 'Healthcare', industry: 'Pharmaceuticals' },
  { symbol: 'SHEL.L', displayTicker: 'SHEL', name: 'Shell plc', exchange: 'LSE', country: 'United Kingdom', region: 'europe', currency: 'GBP', sector: 'Energy', industry: 'Integrated Oil & Gas' },
  { symbol: 'HSBA.L', displayTicker: 'HSBA', name: 'HSBC Holdings plc', exchange: 'LSE', country: 'United Kingdom', region: 'europe', currency: 'GBP', sector: 'Financials', industry: 'Diversified Banks' },
  { symbol: 'ULVR.L', displayTicker: 'ULVR', name: 'Unilever PLC', exchange: 'LSE', country: 'United Kingdom', region: 'europe', currency: 'GBP', sector: 'Consumer Staples', industry: 'Personal Care & Foods' },
  { symbol: 'NESN.SW', displayTicker: 'NESN', name: 'Nestlé S.A.', exchange: 'SIX Swiss', country: 'Switzerland', region: 'europe', currency: 'CHF', sector: 'Consumer Staples', industry: 'Packaged Foods' },
  { symbol: 'NOVN.SW', displayTicker: 'NOVN', name: 'Novartis AG', exchange: 'SIX Swiss', country: 'Switzerland', region: 'europe', currency: 'CHF', sector: 'Healthcare', industry: 'Pharmaceuticals' },
  { symbol: 'ROG.SW', displayTicker: 'ROG', name: 'Roche Holding AG', exchange: 'SIX Swiss', country: 'Switzerland', region: 'europe', currency: 'CHF', sector: 'Healthcare', industry: 'Pharmaceuticals & Diagnostics' },
  { symbol: 'ARM', displayTicker: 'ARM', name: 'Arm Holdings plc (ADR)', exchange: 'NASDAQ', country: 'United Kingdom', region: 'europe', currency: 'USD', sector: 'Technology', industry: 'Semiconductor IP', securityType: 'ADR' },

  // ---- Asian & APAC Markets ----
  { symbol: 'TSM', displayTicker: 'TSM', name: 'Taiwan Semiconductor Manufacturing Co. (ADR)', exchange: 'NYSE', country: 'Taiwan', region: 'asia', currency: 'USD', sector: 'Technology', industry: 'Semiconductor Foundry', securityType: 'ADR' },
  { symbol: '7203.T', displayTicker: '7203.T', name: 'Toyota Motor Corporation', exchange: 'Tokyo TSE', country: 'Japan', region: 'asia', currency: 'JPY', sector: 'Consumer Discretionary', industry: 'Automobiles' },
  { symbol: '6758.T', displayTicker: '6758.T', name: 'Sony Group Corporation', exchange: 'Tokyo TSE', country: 'Japan', region: 'asia', currency: 'JPY', sector: 'Technology', industry: 'Consumer Electronics & Media' },
  { symbol: '8035.T', displayTicker: '8035.T', name: 'Tokyo Electron Limited', exchange: 'Tokyo TSE', country: 'Japan', region: 'asia', currency: 'JPY', sector: 'Technology', industry: 'Semiconductor Equipment' },
  { symbol: '9984.T', displayTicker: '9984.T', name: 'SoftBank Group Corp.', exchange: 'Tokyo TSE', country: 'Japan', region: 'asia', currency: 'JPY', sector: 'Communication Services', industry: 'Tech Investment Holdings' },
  { symbol: '0700.HK', displayTicker: '0700.HK', name: 'Tencent Holdings Limited', exchange: 'HKEX', country: 'Hong Kong', region: 'asia', currency: 'HKD', sector: 'Communication Services', industry: 'Interactive Media & Gaming' },
  { symbol: '9988.HK', displayTicker: '9988.HK', name: 'Alibaba Group Holding Limited', exchange: 'HKEX', country: 'Hong Kong', region: 'asia', currency: 'HKD', sector: 'Consumer Discretionary', industry: 'E-Commerce & Cloud' },
  { symbol: '1299.HK', displayTicker: '1299.HK', name: 'AIA Group Limited', exchange: 'HKEX', country: 'Hong Kong', region: 'asia', currency: 'HKD', sector: 'Financials', industry: 'Life Insurance' },
  { symbol: '005930.KS', displayTicker: '005930.KS', name: 'Samsung Electronics Co., Ltd.', exchange: 'KRX', country: 'South Korea', region: 'asia', currency: 'KRW', sector: 'Technology', industry: 'Memory & Consumer Tech' },
  { symbol: 'BHP.AX', displayTicker: 'BHP.AX', name: 'BHP Group Limited', exchange: 'ASX', country: 'Australia', region: 'asia', currency: 'AUD', sector: 'Materials', industry: 'Diversified Metals & Mining' },
  { symbol: 'CBA.AX', displayTicker: 'CBA.AX', name: 'Commonwealth Bank of Australia', exchange: 'ASX', country: 'Australia', region: 'asia', currency: 'AUD', sector: 'Financials', industry: 'Diversified Banks' },

  // ---- Other International (Canada / LatAm) ----
  { symbol: 'SHOP.TO', displayTicker: 'SHOP.TO', name: 'Shopify Inc.', exchange: 'TSX', country: 'Canada', region: 'other', currency: 'CAD', sector: 'Technology', industry: 'E-Commerce Infrastructure' },
  { symbol: 'RY.TO', displayTicker: 'RY.TO', name: 'Royal Bank of Canada', exchange: 'TSX', country: 'Canada', region: 'other', currency: 'CAD', sector: 'Financials', industry: 'Diversified Banks' },
  { symbol: 'TD.TO', displayTicker: 'TD.TO', name: 'The Toronto-Dominion Bank', exchange: 'TSX', country: 'Canada', region: 'other', currency: 'CAD', sector: 'Financials', industry: 'Diversified Banks' },
  { symbol: 'MELI', displayTicker: 'MELI', name: 'MercadoLibre, Inc.', exchange: 'NASDAQ', country: 'Uruguay / LatAm', region: 'other', currency: 'USD', sector: 'Consumer Discretionary', industry: 'E-Commerce & Fintech' },
  { symbol: 'NU', displayTicker: 'NU', name: 'Nu Holdings Ltd.', exchange: 'NYSE', country: 'Brazil', region: 'other', currency: 'USD', sector: 'Financials', industry: 'Digital Banking' },
];

const BENCHMARK_SPECS: Array<{
  id: string;
  symbol: string;
  yahooSymbol: string;
  name: string;
  country: string;
  region: GlobalRegionId;
  currency: string;
  tz: string;
  openMin: number;
  closeMin: number;
  provider: string;
  inceptionDate: string;
  weightingMethod: string;
  rebalancingFrequency: string;
  constituentCountLabel: string;
  description: string;
}> = [
  { id: 'sp500', symbol: 'S&P 500', yahooSymbol: '^GSPC', name: 'S&P 500 Index', country: 'United States', region: 'us', currency: 'USD', tz: 'America/New_York', openMin: 9 * 60 + 30, closeMin: 16 * 60, provider: 'S&P Dow Jones Indices', inceptionDate: '04 Mar 1957', weightingMethod: 'Float-adjusted market capitalization', rebalancingFrequency: 'Quarterly (Mar, Jun, Sep, Dec)', constituentCountLabel: '500 Large-Cap US Equities', description: 'Flagship US large-cap equity benchmark covering approximately 80% of available US market capitalization.' },
  { id: 'nasdaq', symbol: 'NASDAQ', yahooSymbol: '^IXIC', name: 'NASDAQ Composite', country: 'United States', region: 'us', currency: 'USD', tz: 'America/New_York', openMin: 9 * 60 + 30, closeMin: 16 * 60, provider: 'Nasdaq Global Indexes', inceptionDate: '05 Feb 1971', weightingMethod: 'Market capitalization weighted', rebalancingFrequency: 'Continuous corporate-action updates', constituentCountLabel: '3,000+ Nasdaq Listed Equities', description: 'Broad market-cap-weighted index tracking virtually all common equities listed on the Nasdaq stock exchange.' },
  { id: 'nasdaq100', symbol: 'NASDAQ 100', yahooSymbol: '^NDX', name: 'NASDAQ 100 Index', country: 'United States', region: 'us', currency: 'USD', tz: 'America/New_York', openMin: 9 * 60 + 30, closeMin: 16 * 60, provider: 'Nasdaq Global Indexes', inceptionDate: '31 Jan 1985', weightingMethod: 'Modified market capitalization weighted', rebalancingFrequency: 'Annual reconstitution (Dec) & Quarterly rebalance', constituentCountLabel: '100 Non-Financial Nasdaq Leaders', description: 'Tracks the 100 largest non-financial domestic and international companies listed on Nasdaq.' },
  { id: 'dow', symbol: 'DOW 30', yahooSymbol: '^DJI', name: 'Dow Jones Industrial Average', country: 'United States', region: 'us', currency: 'USD', tz: 'America/New_York', openMin: 9 * 60 + 30, closeMin: 16 * 60, provider: 'S&P Dow Jones Indices', inceptionDate: '26 May 1896', weightingMethod: 'Price-weighted', rebalancingFrequency: 'As-needed committee selection', constituentCountLabel: '30 Blue-Chip US Leaders', description: 'Historic price-weighted benchmark of 30 prominent, financially established US blue-chip corporations.' },
  { id: 'russell2000', symbol: 'RUSSELL 2000', yahooSymbol: '^RUT', name: 'Russell 2000 Small Cap', country: 'United States', region: 'us', currency: 'USD', tz: 'America/New_York', openMin: 9 * 60 + 30, closeMin: 16 * 60, provider: 'FTSE Russell', inceptionDate: '01 Jan 1984', weightingMethod: 'Float-adjusted market capitalization', rebalancingFrequency: 'Annual reconstitution (June)', constituentCountLabel: '~2,000 Small-Cap US Equities', description: 'Primary benchmark for US small-cap equities representing the bottom 2,000 stocks of the Russell 3000.' },
  { id: 'ftse100', symbol: 'FTSE 100', yahooSymbol: '^FTSE', name: 'FTSE 100 Index', country: 'United Kingdom', region: 'europe', currency: 'GBP', tz: 'Europe/London', openMin: 8 * 60, closeMin: 16 * 60 + 30, provider: 'FTSE Russell', inceptionDate: '03 Jan 1984', weightingMethod: 'Free-float market capitalization', rebalancingFrequency: 'Quarterly (Mar, Jun, Sep, Dec)', constituentCountLabel: '100 LSE Blue-Chip Constituents', description: 'Tracks the 100 largest qualifying companies listed on the London Stock Exchange by full market cap.' },
  { id: 'dax', symbol: 'DAX 40', yahooSymbol: '^GDAXI', name: 'DAX Performance Index', country: 'Germany', region: 'europe', currency: 'EUR', tz: 'Europe/Berlin', openMin: 9 * 60, closeMin: 17 * 60 + 30, provider: 'STOXX / Deutsche Börse', inceptionDate: '01 Jul 1988', weightingMethod: 'Free-float market capitalization (capped 15%)', rebalancingFrequency: 'Semi-annual (Mar, Sep) & Quarterly review', constituentCountLabel: '40 Prime Standard German Equities', description: 'Germany benchmark index measuring total performance of the 40 largest and most liquid Frankfurt Prime Standard issuers.' },
  { id: 'cac40', symbol: 'CAC 40', yahooSymbol: '^FCHI', name: 'CAC 40 Paris', country: 'France', region: 'europe', currency: 'EUR', tz: 'Europe/Paris', openMin: 9 * 60, closeMin: 17 * 60 + 30, provider: 'Euronext', inceptionDate: '31 Dec 1987', weightingMethod: 'Free-float market capitalization (capped 15%)', rebalancingFrequency: 'Quarterly review', constituentCountLabel: '40 Euronext Paris Blue Chips', description: 'Benchmark French equity index reflecting the 40 most significant stocks on Euronext Paris.' },
  { id: 'smi', symbol: 'SMI', yahooSymbol: '^SSMI', name: 'Swiss Market Index', country: 'Switzerland', region: 'europe', currency: 'CHF', tz: 'Europe/Zurich', openMin: 9 * 60, closeMin: 17 * 60 + 30, provider: 'SIX Swiss Exchange', inceptionDate: '30 Jun 1988', weightingMethod: 'Free-float market capitalization (capped 18%)', rebalancingFrequency: 'Annual reconstitution (Sep) & Quarterly weight cap', constituentCountLabel: '20 Largest Swiss Equities', description: 'Switzerland blue-chip index capturing the 20 largest and most liquid stocks on SIX Swiss Exchange.' },
  { id: 'nikkei225', symbol: 'NIKKEI 225', yahooSymbol: '^N225', name: 'Nikkei 225 Tokyo', country: 'Japan', region: 'asia', currency: 'JPY', tz: 'Asia/Tokyo', openMin: 9 * 60, closeMin: 15 * 60, provider: 'Nikkei Inc.', inceptionDate: '07 Sep 1950', weightingMethod: 'Price-weighted (adjusted par value)', rebalancingFrequency: 'Semi-annual (Apr, Oct)', constituentCountLabel: '225 Tokyo Prime Equities', description: 'Premier price-weighted equity gauge of 225 top-tier companies listed on the Tokyo Stock Exchange Prime Market.' },
  { id: 'hangseng', symbol: 'HANG SENG', yahooSymbol: '^HSI', name: 'Hang Seng Index', country: 'Hong Kong', region: 'asia', currency: 'HKD', tz: 'Asia/Hong_Kong', openMin: 9 * 60 + 30, closeMin: 16 * 60, provider: 'Hang Seng Indexes', inceptionDate: '24 Nov 1969', weightingMethod: 'Free-float market capitalization (8% cap)', rebalancingFrequency: 'Quarterly review', constituentCountLabel: '~82 HKEX Main Board Leaders', description: 'Flagship Hong Kong benchmark covering the largest and most liquid enterprises listed on HKEX.' },
  { id: 'asx200', symbol: 'ASX 200', yahooSymbol: '^AXJO', name: 'S&P/ASX 200 Australia', country: 'Australia', region: 'asia', currency: 'AUD', tz: 'Australia/Sydney', openMin: 10 * 60, closeMin: 16 * 60, provider: 'S&P Dow Jones Indices', inceptionDate: '03 Apr 2000', weightingMethod: 'Float-adjusted market capitalization', rebalancingFrequency: 'Quarterly (Mar, Jun, Sep, Dec)', constituentCountLabel: '200 ASX Institutional Leaders', description: 'Australia primary institutional benchmark representing ~80% of Australian equity market capitalization.' },
  { id: 'tsx', symbol: 'TSX COMP', yahooSymbol: '^GSPTSE', name: 'S&P/TSX Composite', country: 'Canada', region: 'other', currency: 'CAD', tz: 'America/Toronto', openMin: 9 * 60 + 30, closeMin: 16 * 60, provider: 'S&P Dow Jones Indices / TMX', inceptionDate: '01 Jan 1977', weightingMethod: 'Float-adjusted market capitalization', rebalancingFrequency: 'Quarterly review', constituentCountLabel: '~225 Canadian TSX Leaders', description: 'Principal headline gauge of the Canadian equity market spanning energy, financials, industrials, and materials.' },
];

function isLocalMarketOpen(tz: string, openMin: number, closeMin: number): boolean {
  try {
    const s = new Date().toLocaleString('en-US', { timeZone: tz });
    const d = new Date(s);
    const day = d.getDay();
    if (day === 0 || day === 6) return false;
    const mins = d.getHours() * 60 + d.getMinutes();
    return mins >= openMin && mins <= closeMin;
  } catch {
    return false;
  }
}

const SEC_USER_AGENT = 'NorthManAnalytics/1.0 contact@northmananalytics.com';
const GLOBAL_CACHE_FILE = '/tmp/northman-global-master.json';

interface GlobalRecord {
  symbol: string;
  displayTicker: string;
  name: string;
  exchange: string;
  country: string;
  region: GlobalRegionId;
  currency: string;
  sector: string;
  industry: string;
  securityType: 'Ordinary Equity' | 'ADR';
  cik?: string;
  price: number | null;
  changeAbs: number | null;
  changePercent: number | null;
  marketCap: number | null;
  pe: number | null;
  pb: number | null;
  roe: number | null;
  dividendYield: number | null;
  revenueGrowth: number | null;
  week52High: number | null;
  week52Low: number | null;
  volume: number | null;
  quoteStatus: DataFeedStatus | 'unquoted';
  quoteUpdatedAt: string | null;
  flagshipRank?: number;
}

class GlobalEquityService {
  private master: GlobalRecord[] = [];
  private bySymbol = new Map<string, GlobalRecord>();
  private initPromise: Promise<void> | null = null;
  private initialized = false;
  private lastFlagshipQuoteSync = 0;

  async ensureInitialized(): Promise<void> {
    if (this.initialized) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = this.loadMaster();
    try {
      await this.initPromise;
    } finally {
      this.initPromise = null;
    }
  }

  private async loadMaster(): Promise<void> {
    // 1. Always load curated global flagship seeds first so instant fallback exists
    const seedMap = new Map<string, GlobalRecord>();
    FLAGSHIP_GLOBAL_SEEDS.forEach((s, idx) => {
      seedMap.set(s.symbol.toUpperCase(), {
        symbol: s.symbol,
        displayTicker: s.displayTicker,
        name: s.name,
        exchange: s.exchange,
        country: s.country,
        region: s.region,
        currency: s.currency,
        sector: s.sector,
        industry: s.industry,
        securityType: s.securityType ?? 'Ordinary Equity',
        price: null,
        changeAbs: null,
        changePercent: null,
        marketCap: null,
        pe: null,
        pb: null,
        roe: null,
        dividendYield: null,
        revenueGrowth: null,
        week52High: null,
        week52Low: null,
        volume: null,
        quoteStatus: 'unquoted',
        quoteUpdatedAt: null,
        flagshipRank: idx + 1,
      });
    });

    // 2. Try SEC EDGAR company_tickers.json (~10,000 SEC-registered US companies with CIK)
    let secLoaded = false;
    try {
      const stat = await fs.stat(GLOBAL_CACHE_FILE).catch(() => null);
      let rawText: string | null = null;
      if (stat && Date.now() - stat.mtimeMs < 24 * 60 * 60 * 1000) {
        rawText = await fs.readFile(GLOBAL_CACHE_FILE, 'utf8');
      } else {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 7000);
        const res = await fetch('https://www.sec.gov/files/company_tickers.json', {
          signal: controller.signal,
          headers: { 'User-Agent': SEC_USER_AGENT },
        });
        clearTimeout(timer);
        if (res.ok) {
          rawText = await res.text();
          await fs.writeFile(GLOBAL_CACHE_FILE, rawText, 'utf8').catch(() => {});
        }
      }

      if (rawText) {
        const parsed = JSON.parse(rawText) as Record<
          string,
          { cik_str?: number; ticker?: string; title?: string }
        >;
        const seenCik = new Set<string>();
        for (const entry of Object.values(parsed)) {
          const ticker = entry?.ticker?.trim().toUpperCase();
          const title = entry?.title?.trim();
          const cikNum = entry?.cik_str;
          if (!ticker || !title || !cikNum) continue;
          // Exclude obvious warrants, rights, units, preferred suffixes to keep ordinary equity focus clean
          if (/-(WT|WS|UN|RI)$/.test(ticker) || / (ETF|FUND|TRUST|NOTE|WARRANT)\b/i.test(title)) {
            continue;
          }
          const cik = String(cikNum).padStart(10, '0');
          const yahooTicker = ticker.replace(/\./g, '-');
          const existing = seedMap.get(yahooTicker) ?? seedMap.get(ticker);
          if (existing) {
            existing.cik = cik;
            seenCik.add(cik);
            continue;
          }
          // Deduplicate multi-class SEC filings by CIK (keep first primary ticker per CIK)
          if (seenCik.has(cik)) continue;
          seenCik.add(cik);

          seedMap.set(yahooTicker, {
            symbol: yahooTicker,
            displayTicker: ticker,
            name: title,
            exchange: 'US Equity (SEC)',
            country: 'United States',
            region: 'us',
            currency: 'USD',
            sector: 'US Listed Equities',
            industry: 'SEC Registered Issuer',
            securityType: 'Ordinary Equity',
            cik,
            price: null,
            changeAbs: null,
            changePercent: null,
            marketCap: null,
            pe: null,
            pb: null,
            roe: null,
            dividendYield: null,
            revenueGrowth: null,
            week52High: null,
            week52Low: null,
            volume: null,
            quoteStatus: 'unquoted',
            quoteUpdatedAt: null,
          });
        }
        secLoaded = true;
      }
    } catch {
      secLoaded = false;
    }

    this.master = Array.from(seedMap.values());
    this.bySymbol.clear();
    for (const rec of this.master) {
      this.bySymbol.set(rec.symbol.toUpperCase(), rec);
      this.bySymbol.set(rec.displayTicker.toUpperCase(), rec);
      if (rec.cik) this.bySymbol.set(rec.cik, rec);
    }

    this.initialized = true;
    console.log(
      `GlobalEquityService initialized: ${this.master.length} securities (SEC EDGAR sync: ${secLoaded ? 'OK' : 'seed fallback'})`
    );

    // Warm quotes for flagship list asynchronously or on initial calls
    void this.refreshBatchQuotes(FLAGSHIP_GLOBAL_SEEDS.map((s) => s.symbol));
  }

  private async refreshBatchQuotes(symbols: string[]): Promise<void> {
    if (symbols.length === 0) return;
    const quoteMap = await fetchYahooBatchQuotes(symbols);
    const nowIso = new Date().toISOString();
    for (const sym of symbols) {
      const q = quoteMap.get(sym);
      const rec = this.bySymbol.get(sym.toUpperCase());
      if (!q || !rec) continue;
      if (typeof q.regularMarketPrice === 'number') {
        rec.price = Number(q.regularMarketPrice.toFixed(2));
      }
      if (typeof q.regularMarketChange === 'number') {
        rec.changeAbs = Number(q.regularMarketChange.toFixed(2));
      }
      if (typeof q.regularMarketChangePercent === 'number') {
        rec.changePercent = Number(q.regularMarketChangePercent.toFixed(2));
      }
      if (typeof q.marketCap === 'number' && q.marketCap > 0) {
        rec.marketCap = q.marketCap;
      }
      if (typeof q.trailingPE === 'number' && q.trailingPE > 0 && q.trailingPE < 1000) {
        rec.pe = Number(q.trailingPE.toFixed(2));
      }
      if (typeof q.priceToBook === 'number' && q.priceToBook > 0) {
        rec.pb = Number(q.priceToBook.toFixed(2));
      }
      const dy =
        typeof q.trailingAnnualDividendYield === 'number'
          ? q.trailingAnnualDividendYield * 100
          : typeof q.dividendYield === 'number'
            ? q.dividendYield
            : null;
      if (dy !== null && dy >= 0 && dy < 30) {
        rec.dividendYield = Number(dy.toFixed(2));
      }
      if (typeof q.fiftyTwoWeekHigh === 'number') {
        rec.week52High = Number(q.fiftyTwoWeekHigh.toFixed(2));
      }
      if (typeof q.fiftyTwoWeekLow === 'number') {
        rec.week52Low = Number(q.fiftyTwoWeekLow.toFixed(2));
      }
      if (typeof q.regularMarketVolume === 'number') {
        rec.volume = q.regularMarketVolume;
      }
      rec.quoteStatus = q.marketState === 'REGULAR' ? 'delayed' : 'closed';
      rec.quoteUpdatedAt = nowIso;
    }
  }

  private toSummary(rec: GlobalRecord, ratesByCur: Record<string, { rate: number }>): GlobalSecuritySummary {
    const fxRate = ratesByCur[rec.currency.toUpperCase()]?.rate ?? null;
    return {
      id: rec.symbol,
      symbol: rec.symbol,
      displayTicker: rec.displayTicker,
      name: rec.name,
      exchange: rec.exchange,
      country: rec.country,
      region: rec.region,
      currency: rec.currency,
      sector: rec.sector,
      industry: rec.industry,
      securityType: rec.securityType,
      cik: rec.cik,
      price: rec.price,
      priceInr: convertAmountToInr(rec.price, fxRate),
      changeAbs: rec.changeAbs,
      changePercent: rec.changePercent,
      marketCap: rec.marketCap,
      marketCapInrCr: convertRawMarketCapToInrCr(rec.marketCap, fxRate),
      pe: rec.pe,
      pb: rec.pb,
      roe: rec.roe,
      dividendYield: rec.dividendYield,
      revenueGrowth: rec.revenueGrowth,
      week52High: rec.week52High,
      week52Low: rec.week52Low,
      volume: rec.volume,
      fxRateToInr: fxRate,
      quoteStatus: rec.quoteStatus,
      quoteUpdatedAt: rec.quoteUpdatedAt,
    };
  }

  async getGlobalOverview(region: GlobalRegionId | 'all' = 'all'): Promise<GlobalMarketsOverviewResponse> {
    await this.ensureInitialized();
    const fxSnapshot = await getFxRatesSnapshot();

    if (Date.now() - this.lastFlagshipQuoteSync > 90 * 1000) {
      await this.refreshBatchQuotes(FLAGSHIP_GLOBAL_SEEDS.map((s) => s.symbol));
      this.lastFlagshipQuoteSync = Date.now();
    }

    const filteredSpecs =
      region === 'all' ? BENCHMARK_SPECS : BENCHMARK_SPECS.filter((b) => b.region === region);
    const benchQuotes = await fetchYahooBatchQuotes(filteredSpecs.map((b) => b.yahooSymbol));

    const benchmarks: GlobalBenchmarkIndex[] = filteredSpecs.map((spec) => {
      const q = benchQuotes.get(spec.yahooSymbol);
      const price = typeof q?.regularMarketPrice === 'number' ? Number(q.regularMarketPrice.toFixed(2)) : null;
      const chgAbs = typeof q?.regularMarketChange === 'number' ? Number(q.regularMarketChange.toFixed(2)) : null;
      const chgPct = typeof q?.regularMarketChangePercent === 'number' ? Number(q.regularMarketChangePercent.toFixed(2)) : null;
      const fxRate = fxSnapshot.ratesByCurrency[spec.currency]?.rate ?? null;
      const open = isLocalMarketOpen(spec.tz, spec.openMin, spec.closeMin);

      return {
        id: spec.id,
        symbol: spec.symbol,
        name: spec.name,
        country: spec.country,
        region: spec.region,
        currency: spec.currency,
        value: price,
        changeAbs: chgAbs,
        changePercent: chgPct,
        valueInr: convertAmountToInr(price, fxRate),
        marketOpen: open,
        sessionLabel: open ? 'Session Open' : 'Session Closed',
        status: price !== null ? ((open ? 'delayed' : 'closed') as DataFeedStatus) : 'unavailable',
        provider: spec.provider,
        inceptionDate: spec.inceptionDate,
        dayHigh: typeof q?.regularMarketDayHigh === 'number' ? Number(q.regularMarketDayHigh.toFixed(2)) : null,
        dayLow: typeof q?.regularMarketDayLow === 'number' ? Number(q.regularMarketDayLow.toFixed(2)) : null,
        week52High: typeof q?.fiftyTwoWeekHigh === 'number' ? Number(q.fiftyTwoWeekHigh.toFixed(2)) : null,
        week52Low: typeof q?.fiftyTwoWeekLow === 'number' ? Number(q.fiftyTwoWeekLow.toFixed(2)) : null,
        lastUpdated: new Date().toISOString(),
        description: spec.description,
      };
    });

    const pool = this.master
      .filter((r) => (region === 'all' ? true : r.region === region))
      .filter((r) => r.flagshipRank !== undefined);

    const summaries = pool.map((r) => this.toSummary(r, fxSnapshot.ratesByCurrency));
    const quoted = summaries.filter((s) => s.price !== null && s.changePercent !== null);

    const topGainers = [...quoted]
      .filter((s) => (s.changePercent ?? 0) > 0)
      .sort((a, b) => (b.changePercent ?? 0) - (a.changePercent ?? 0))
      .slice(0, 6);

    const topLosers = [...quoted]
      .filter((s) => (s.changePercent ?? 0) < 0)
      .sort((a, b) => (a.changePercent ?? 0) - (b.changePercent ?? 0))
      .slice(0, 6);

    const featuredStocks = [...summaries]
      .sort((a, b) => (b.marketCap ?? 0) - (a.marketCap ?? 0))
      .slice(0, 12);

    return {
      region,
      fxSnapshot,
      benchmarks,
      featuredStocks,
      topGainers,
      topLosers,
      universeStats: {
        totalSecurities: this.master.length,
        usSecListedCount: this.master.filter((m) => m.region === 'us').length,
        europeCount: this.master.filter((m) => m.region === 'europe').length,
        asiaCount: this.master.filter((m) => m.region === 'asia').length,
        otherInternationalCount: this.master.filter((m) => m.region === 'other').length,
      },
      lastUpdated: new Date().toISOString(),
      quality: {
        source: 'SEC EDGAR Company Tickers Master, Yahoo Finance Quotes & ECB Frankfurter FX',
        reportingPeriod: new Date().toISOString().slice(0, 10),
        lastUpdated: new Date().toISOString(),
        frequency: 'Real-Time / Intraday',
        unit: 'Original Listing Currency + Indicative INR Equivalent',
        status: 'Available',
      },
    };
  }

  async getFlagshipStocksWithQuotes(): Promise<{
    stocks: GlobalSecuritySummary[];
    usdInr: number | null;
    lastUpdated: string;
  }> {
    await this.ensureInitialized();
    const fxSnapshot = await getFxRatesSnapshot();
    if (Date.now() - this.lastFlagshipQuoteSync > 90 * 1000) {
      await this.refreshBatchQuotes(FLAGSHIP_GLOBAL_SEEDS.map((s) => s.symbol));
      this.lastFlagshipQuoteSync = Date.now();
    }
    const pool = this.master.filter((r) => r.flagshipRank !== undefined);
    return {
      stocks: pool.map((r) => this.toSummary(r, fxSnapshot.ratesByCurrency)),
      usdInr: fxSnapshot.usdInr?.rate ?? null,
      lastUpdated: new Date().toISOString(),
    };
  }

  async getGlobalIndexDirectory(): Promise<{
    items: GlobalBenchmarkIndex[];
    lastUpdated: string;
  }> {
    const overview = await this.getGlobalOverview('all');
    return {
      items: overview.benchmarks,
      lastUpdated: overview.lastUpdated,
    };
  }

  async getGlobalIndexDetail(
    slugOrId: string,
    period: StockChartPeriod | '10Y' = '1Y'
  ): Promise<GlobalIndexDetailResponse | null> {
    const clean = decodeURIComponent(slugOrId).trim().toLowerCase();
    const spec = BENCHMARK_SPECS.find(
      (b) => b.id.toLowerCase() === clean || b.symbol.toLowerCase() === clean
    );
    if (!spec) return null;

    const fxSnapshot = await getFxRatesSnapshot();
    const periodMap: Record<StockChartPeriod | '10Y', { range: string; interval: string }> = {
      '1D': { range: '1d', interval: '5m' },
      '1W': { range: '5d', interval: '15m' },
      '1M': { range: '1mo', interval: '1d' },
      '3M': { range: '3mo', interval: '1d' },
      '6M': { range: '6mo', interval: '1d' },
      '1Y': { range: '1y', interval: '1d' },
      '3Y': { range: '3y', interval: '1wk' },
      '5Y': { range: '5y', interval: '1wk' },
      '10Y': { range: '10y', interval: '1mo' },
      ALL: { range: 'max', interval: '1mo' },
    };
    const cfg = periodMap[period] ?? periodMap['1Y'];

    const [quoteMap, chartRes, statsRes] = await Promise.all([
      fetchYahooBatchQuotes([spec.yahooSymbol]),
      fetchYahooChart(spec.yahooSymbol, cfg.range, cfg.interval),
      fetchYahooChart(spec.yahooSymbol, '5y', '1d'),
    ]);

    const q = quoteMap.get(spec.yahooSymbol);
    const price = typeof q?.regularMarketPrice === 'number' ? Number(q.regularMarketPrice.toFixed(2)) : null;
    const chgAbs = typeof q?.regularMarketChange === 'number' ? Number(q.regularMarketChange.toFixed(2)) : null;
    const chgPct = typeof q?.regularMarketChangePercent === 'number' ? Number(q.regularMarketChangePercent.toFixed(2)) : null;
    const fxRate = fxSnapshot.ratesByCurrency[spec.currency]?.rate ?? null;
    const open = isLocalMarketOpen(spec.tz, spec.openMin, spec.closeMin);

    const points: GlobalIndexDetailResponse['points'] = [];
    const ts = chartRes?.timestamp ?? [];
    const quote = chartRes?.indicators?.quote?.[0];
    for (let i = 0; i < ts.length; i++) {
      const close = quote?.close?.[i];
      if (typeof close !== 'number' || !Number.isFinite(close)) continue;
      const isIntraday = period === '1D' || period === '1W';
      points.push({
        time: isIntraday ? String(ts[i]) : new Date(ts[i] * 1000).toISOString().slice(0, 10),
        close: Number(close.toFixed(2)),
        open: typeof quote?.open?.[i] === 'number' ? Number(quote.open[i]!.toFixed(2)) : undefined,
        high: typeof quote?.high?.[i] === 'number' ? Number(quote.high[i]!.toFixed(2)) : undefined,
        low: typeof quote?.low?.[i] === 'number' ? Number(quote.low[i]!.toFixed(2)) : undefined,
      });
    }

    const dailySeries: Array<{ time: string; close: number; high?: number; low?: number }> = [];
    const sTs = statsRes?.timestamp ?? [];
    const sQuote = statsRes?.indicators?.quote?.[0];
    for (let i = 0; i < sTs.length; i++) {
      const c = sQuote?.close?.[i];
      if (typeof c === 'number' && Number.isFinite(c)) {
        dailySeries.push({
          time: new Date(sTs[i] * 1000).toISOString().slice(0, 10),
          close: c,
          high: typeof sQuote?.high?.[i] === 'number' ? sQuote.high[i]! : undefined,
          low: typeof sQuote?.low?.[i] === 'number' ? sQuote.low[i]! : undefined,
        });
      }
    }
    const performance = computeIndexPerformanceStats(dailySeries);
    const nowIso = new Date().toISOString();

    return {
      summary: {
        id: spec.id,
        symbol: spec.symbol,
        yahooSymbol: spec.yahooSymbol,
        name: spec.name,
        country: spec.country,
        region: spec.region,
        currency: spec.currency,
        value: price ?? (points.length > 0 ? points[points.length - 1].close : null),
        changeAbs: chgAbs,
        changePercent: chgPct,
        valueInr: convertAmountToInr(price, fxRate),
        marketOpen: open,
        sessionLabel: open ? 'Session Open' : 'Session Closed',
        status: price !== null ? ((open ? 'delayed' : 'closed') as DataFeedStatus) : points.length > 0 ? 'closed' : 'unavailable',
        provider: spec.provider,
        inceptionDate: spec.inceptionDate,
        dayHigh: typeof q?.regularMarketDayHigh === 'number' ? Number(q.regularMarketDayHigh.toFixed(2)) : null,
        dayLow: typeof q?.regularMarketDayLow === 'number' ? Number(q.regularMarketDayLow.toFixed(2)) : null,
        week52High: (typeof q?.fiftyTwoWeekHigh === 'number' ? Number(q.fiftyTwoWeekHigh.toFixed(2)) : null) ?? performance.high52W,
        week52Low: (typeof q?.fiftyTwoWeekLow === 'number' ? Number(q.fiftyTwoWeekLow.toFixed(2)) : null) ?? performance.low52W,
        lastUpdated: nowIso,
        description: spec.description,
        methodologySummary: `${spec.weightingMethod} benchmark maintained by ${spec.provider}.`,
        weightingMethod: spec.weightingMethod,
        rebalancingFrequency: spec.rebalancingFrequency,
        constituentCountLabel: spec.constituentCountLabel,
      },
      performance,
      chartPeriod: period,
      points,
      constituentsNote: `Official constituent weights and full licensed index rebalance schedules for ${spec.name} require a commercial ${spec.provider} index feed and are intentionally not fabricated.`,
      valuationNote: `Index-level trailing P/E, P/B, and dividend yield require licensed index-provider calculation feeds (${spec.provider}).`,
      quality: {
        source: `Yahoo Finance (${spec.yahooSymbol}) · ${spec.provider} Benchmark Reference`,
        reportingPeriod: nowIso.slice(0, 10),
        lastUpdated: nowIso,
        frequency: 'Daily',
        unit: `Index Points (${spec.currency})`,
        status: points.length > 0 || price !== null ? 'Available' : 'Insufficient data',
      },
    };
  }

  async queryGlobalUniverse(query: GlobalUniverseQuery): Promise<GlobalUniverseResponse> {
    await this.ensureInitialized();
    const fxSnapshot = await getFxRatesSnapshot();

    const qLower = (query.q ?? '').trim().toLowerCase();
    const filtered = this.master.filter((r) => {
      if (query.region && query.region !== 'all' && r.region !== query.region) return false;
      if (query.country && query.country !== 'All' && r.country !== query.country) return false;
      if (query.exchange && query.exchange !== 'All' && r.exchange !== query.exchange) return false;
      if (query.sector && query.sector !== 'All' && r.sector !== query.sector) return false;
      if (query.securityType && query.securityType !== 'All' && r.securityType !== query.securityType) {
        return false;
      }
      if (
        typeof query.minMarketCapB === 'number' &&
        (r.marketCap === null || r.marketCap < query.minMarketCapB * 1e9)
      ) {
        return false;
      }
      if (typeof query.maxPe === 'number' && (r.pe === null || r.pe > query.maxPe)) return false;
      if (
        typeof query.minDivYield === 'number' &&
        (r.dividendYield === null || r.dividendYield < query.minDivYield)
      ) {
        return false;
      }
      if (qLower) {
        const hit =
          r.symbol.toLowerCase().includes(qLower) ||
          r.displayTicker.toLowerCase().includes(qLower) ||
          r.name.toLowerCase().includes(qLower) ||
          (r.cik && r.cik.includes(qLower));
        if (!hit) return false;
      }
      return true;
    });

    const sortBy = query.sortBy ?? 'marketCap';
    const dir = query.sortDir === 'asc' ? 1 : -1;

    filtered.sort((a, b) => {
      // Exact ticker prefix match floats to top during search
      if (qLower) {
        const aExact = a.symbol.toLowerCase() === qLower || a.displayTicker.toLowerCase() === qLower;
        const bExact = b.symbol.toLowerCase() === qLower || b.displayTicker.toLowerCase() === qLower;
        if (aExact !== bExact) return aExact ? -1 : 1;
      }

      const getVal = (r: GlobalRecord): number | string | null => {
        switch (sortBy) {
          case 'price':
            return r.price;
          case 'changePercent':
            return r.changePercent;
          case 'pe':
            return r.pe;
          case 'symbol':
            return r.symbol;
          case 'name':
            return r.name;
          case 'marketCap':
          default:
            return r.marketCap;
        }
      };

      const va = getVal(a);
      const vb = getVal(b);
      if (va === null && vb === null) {
        return (a.flagshipRank ?? 999999) - (b.flagshipRank ?? 999999);
      }
      if (va === null) return 1;
      if (vb === null) return -1;
      if (typeof va === 'number' && typeof vb === 'number') {
        return (va - vb) * dir;
      }
      return String(va).localeCompare(String(vb)) * dir;
    });

    const pageSize = Math.min(100, Math.max(10, query.pageSize ?? 25));
    const totalMatching = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalMatching / pageSize));
    const page = Math.min(totalPages, Math.max(1, query.page ?? 1));
    const slice = filtered.slice((page - 1) * pageSize, page * pageSize);

    // Enrich any unquoted rows on the visible page via Yahoo batch quotes
    const unquoted = slice.filter((r) => r.price === null).map((r) => r.symbol);
    if (unquoted.length > 0) {
      await this.refreshBatchQuotes(unquoted);
    }

    const countries = Array.from(new Set(this.master.map((m) => m.country))).sort();
    const exchanges = Array.from(new Set(this.master.map((m) => m.exchange))).sort();
    const sectors = Array.from(new Set(this.master.map((m) => m.sector))).sort();

    return {
      totalInUniverse: this.master.length,
      totalMatching,
      page,
      pageSize,
      totalPages,
      items: slice.map((r) => this.toSummary(r, fxSnapshot.ratesByCurrency)),
      facets: { countries, exchanges, sectors },
      fxSnapshot,
      quality: {
        source: 'SEC EDGAR Global US Master + Flagship International Ordinary Equities',
        reportingPeriod: new Date().toISOString().slice(0, 10),
        lastUpdated: new Date().toISOString(),
        frequency: 'Periodic Master Sync',
        unit: 'Original Currency + Indicative INR',
        status: 'Available',
      },
    };
  }

  private resolveRecord(symbolOrCik: string): GlobalRecord | null {
    const clean = symbolOrCik.trim().toUpperCase();
    const exact = this.bySymbol.get(clean) ?? this.bySymbol.get(clean.replace(/\./g, '-'));
    if (exact) return exact;
    return null;
  }

  async getGlobalStockChart(
    symbol: string,
    period: StockChartPeriod | '10Y' = '1Y'
  ): Promise<GlobalStockChartResponse | null> {
    await this.ensureInitialized();
    let rec = this.resolveRecord(symbol);
    if (!rec) {
      // Allow direct lookup for valid Yahoo/US tickers not yet in master
      rec = {
        symbol: symbol.trim().toUpperCase(),
        displayTicker: symbol.trim().toUpperCase(),
        name: symbol.trim().toUpperCase(),
        exchange: 'Global Exchange',
        country: 'International',
        region: 'us',
        currency: 'USD',
        sector: 'Global Equities',
        industry: 'Equity',
        securityType: 'Ordinary Equity',
        price: null,
        changeAbs: null,
        changePercent: null,
        marketCap: null,
        pe: null,
        pb: null,
        roe: null,
        dividendYield: null,
        revenueGrowth: null,
        week52High: null,
        week52Low: null,
        volume: null,
        quoteStatus: 'unquoted',
        quoteUpdatedAt: null,
      };
    }

    const periodCfg: Record<StockChartPeriod | '10Y', { range: string; interval: string }> = {
      '1D': { range: '1d', interval: '5m' },
      '1W': { range: '5d', interval: '15m' },
      '1M': { range: '1mo', interval: '1d' },
      '3M': { range: '3mo', interval: '1d' },
      '6M': { range: '6mo', interval: '1d' },
      '1Y': { range: '1y', interval: '1d' },
      '3Y': { range: '3y', interval: '1wk' },
      '5Y': { range: '5y', interval: '1wk' },
      '10Y': { range: '10y', interval: '1mo' },
      ALL: { range: 'max', interval: '1mo' },
    };
    const cfg = periodCfg[period] ?? periodCfg['1Y'];
    const benchSpec =
      rec.region === 'europe'
        ? { yahoo: '^FTSE', name: 'FTSE 100' }
        : rec.region === 'asia'
          ? { yahoo: '^N225', name: 'Nikkei 225' }
          : { yahoo: '^GSPC', name: 'S&P 500' };

    const [stockChart, benchChart] = await Promise.all([
      fetchYahooChart(rec.symbol, cfg.range, cfg.interval),
      fetchYahooChart(benchSpec.yahoo, cfg.range, cfg.interval),
    ]);

    if (!stockChart || !stockChart.timestamp || !stockChart.indicators?.quote?.[0]) {
      return null;
    }

    const currency = ((stockChart.meta as { currency?: string } | undefined)?.currency ?? rec.currency).toUpperCase();
    rec.currency = currency;

    const benchMap = new Map<string, number>();
    if (benchChart?.timestamp && benchChart.indicators?.quote?.[0]?.close) {
      const bTs = benchChart.timestamp;
      const bCloses = benchChart.indicators.quote[0].close;
      for (let i = 0; i < bTs.length; i++) {
        const c = bCloses[i];
        if (typeof c === 'number' && Number.isFinite(c)) {
          const key = period === '1D' || period === '1W' ? String(bTs[i]) : new Date(bTs[i] * 1000).toISOString().slice(0, 10);
          benchMap.set(key, Number(c.toFixed(2)));
        }
      }
    }

    const q = stockChart.indicators.quote[0];
    const ts = stockChart.timestamp;
    const basePoints: StockChartPoint[] = [];
    for (let i = 0; i < ts.length; i++) {
      const close = q.close?.[i];
      if (typeof close !== 'number' || !Number.isFinite(close)) continue;
      const open = typeof q.open?.[i] === 'number' ? q.open[i]! : close;
      const high = typeof q.high?.[i] === 'number' ? q.high[i]! : close;
      const low = typeof q.low?.[i] === 'number' ? q.low[i]! : close;
      const key = period === '1D' || period === '1W' ? String(ts[i]) : new Date(ts[i] * 1000).toISOString().slice(0, 10);
      basePoints.push({
        time: key,
        open: Number(open.toFixed(2)),
        high: Number(high.toFixed(2)),
        low: Number(low.toFixed(2)),
        close: Number(close.toFixed(2)),
        volume: typeof q.volume?.[i] === 'number' ? q.volume[i]! : null,
        benchmarkClose: benchMap.get(key),
      });
    }

    if (basePoints.length === 0) return null;

    const startDate =
      period === '1D' || period === '1W'
        ? new Date(ts[0] * 1000 - 5 * 86_400_000).toISOString().slice(0, 10)
        : basePoints[0].time.slice(0, 10);
    const endDate = new Date().toISOString().slice(0, 10);

    const histFx = await getHistoricalFxSeries(currency, startDate, endDate);
    const aligned = computeHistoricalInrSeries(basePoints, histFx.points);

    return {
      symbol: rec.symbol,
      currency,
      period,
      benchmarkSymbol: benchSpec.yahoo,
      benchmarkName: benchSpec.name,
      points: aligned.pointsInr,
      fxCoverage: {
        available: aligned.alignedCount > 0 && aligned.inrReturnPct !== null,
        source: histFx.source,
        originalReturnPct: aligned.originalReturnPct,
        inrReturnPct: aligned.inrReturnPct,
        fxImpactPct: aligned.fxImpactPct,
        startFxRate: aligned.startFxRate,
        endFxRate: aligned.endFxRate,
        note:
          aligned.alignedCount > 0
            ? `INR Returns incorporate date-matched ${currency}/INR FX movement (${histFx.source}).`
            : histFx.note,
      },
      status: rec.quoteStatus === 'unquoted' ? 'closed' : rec.quoteStatus,
      lastUpdated: new Date().toISOString(),
    };
  }

  private async fetchSecSubmissionsAndFacts(cik: string): Promise<{
    filings: SecFilingItem[];
    sicDescription: string | null;
    fiscalYearEnd: string | null;
    companyName: string | null;
    secStatements: ReturnType<typeof normalizeSecCompanyFacts> | null;
  }> {
    const padded = cik.padStart(10, '0');
    const [subRes, factsRes] = await Promise.allSettled([
      fetch(`https://data.sec.gov/submissions/CIK${padded}.json`, {
        signal: AbortSignal.timeout(5500),
        headers: { 'User-Agent': SEC_USER_AGENT },
      }),
      fetch(`https://data.sec.gov/api/xbrl/companyfacts/CIK${padded}.json`, {
        signal: AbortSignal.timeout(6500),
        headers: { 'User-Agent': SEC_USER_AGENT },
      }),
    ]);

    const filings: SecFilingItem[] = [];
    let sicDescription: string | null = null;
    let fiscalYearEnd: string | null = null;
    let companyName: string | null = null;

    if (subRes.status === 'fulfilled' && subRes.value.ok) {
      const subJson = (await subRes.value.json()) as {
        name?: string;
        sicDescription?: string;
        fiscalYearEnd?: string;
        filings?: {
          recent?: {
            accessionNumber?: string[];
            filingDate?: string[];
            reportDate?: string[];
            form?: string[];
            primaryDocument?: string[];
            primaryDocDescription?: string[];
          };
        };
      };
      companyName = subJson.name ?? null;
      sicDescription = subJson.sicDescription ?? null;
      fiscalYearEnd = subJson.fiscalYearEnd ?? null;

      const rec = subJson.filings?.recent;
      const forms = rec?.form ?? [];
      const dates = rec?.filingDate ?? [];
      const repDates = rec?.reportDate ?? [];
      const accs = rec?.accessionNumber ?? [];
      const docs = rec?.primaryDocument ?? [];
      const descs = rec?.primaryDocDescription ?? [];

      const cikNumeric = String(Number(padded));
      for (let i = 0; i < forms.length && filings.length < 25; i++) {
        const form = forms[i] ?? '';
        if (!/^(10-K|10-Q|8-K|20-F|6-K|DEF 14A|4|SC 13G|SC 13D|S-1)/i.test(form)) continue;
        const acc = accs[i] ?? '';
        const accClean = acc.replace(/-/g, '');
        const doc = docs[i] ?? '';
        filings.push({
          accessionNumber: acc,
          form,
          filingDate: dates[i] ?? '',
          reportDate: repDates[i] || null,
          description: descs[i] || `${form} regulatory filing`,
          documentUrl:
            accClean && doc
              ? `https://www.sec.gov/Archives/edgar/data/${cikNumeric}/${accClean}/${doc}`
              : `https://www.sec.gov/edgar/browse/?CIK=${padded}`,
        });
      }
    }

    let secStatements: ReturnType<typeof normalizeSecCompanyFacts> | null = null;
    if (factsRes.status === 'fulfilled' && factsRes.value.ok) {
      // Immediately normalize and release giant raw JSON reference
      const factsJson = (await factsRes.value.json()) as Parameters<typeof normalizeSecCompanyFacts>[0];
      secStatements = normalizeSecCompanyFacts(factsJson);
    }

    return { filings, sicDescription, fiscalYearEnd, companyName, secStatements };
  }

  async getGlobalStockProfile(symbol: string): Promise<GlobalStockResearchProfile | null> {
    await this.ensureInitialized();
    const rec = this.resolveRecord(symbol);
    if (!rec) return null;

    const fxSnapshot = await getFxRatesSnapshot();
    await this.refreshBatchQuotes([rec.symbol]);

    const [summary, chartEvents, secData, tsMap] = await Promise.all([
      fetchYahooQuoteSummary(rec.symbol, [
        'assetProfile',
        'summaryDetail',
        'defaultKeyStatistics',
        'financialData',
        'price',
        'majorHoldersBreakdown',
        'institutionOwnership',
        'fundOwnership',
        'calendarEvents',
      ]),
      fetchYahooChart(rec.symbol, '5y', '1d', true),
      rec.cik ? this.fetchSecSubmissionsAndFacts(rec.cik) : Promise.resolve(null),
      fetchYahooFundamentalsTimeseries(rec.symbol, [
        'annualTotalRevenue',
        'annualGrossProfit',
        'annualOperatingIncome',
        'annualNetIncome',
        'annualDilutedEPS',
        'quarterlyTotalRevenue',
        'quarterlyOperatingIncome',
        'quarterlyNetIncome',
        'annualTotalAssets',
        'annualCashAndCashEquivalents',
        'annualTotalDebt',
        'annualStockholdersEquity',
        'annualOperatingCashFlow',
        'annualCapitalExpenditure',
        'annualFreeCashFlow',
      ]),
    ]);

    const assetProfile = (summary?.assetProfile ?? {}) as Record<string, unknown>;
    const summaryDetail = (summary?.summaryDetail ?? {}) as Record<string, unknown>;
    const keyStats = (summary?.defaultKeyStatistics ?? {}) as Record<string, unknown>;
    const finData = (summary?.financialData ?? {}) as Record<string, unknown>;
    const priceMod = (summary?.price ?? {}) as Record<string, unknown>;
    const majorHolders = (summary?.majorHoldersBreakdown ?? {}) as Record<string, unknown>;
    const instOwnership = (summary?.institutionOwnership as { ownershipList?: Record<string, unknown>[] } | undefined)
      ?.ownershipList ?? [];
    const fundOwnership = (summary?.fundOwnership as { ownershipList?: Record<string, unknown>[] } | undefined)
      ?.ownershipList ?? [];
    const calEvents = (summary?.calendarEvents ?? {}) as Record<string, unknown>;

    const reportingCurrency = (
      (priceMod.currency as string | undefined) ??
      (finData.financialCurrency as string | undefined) ??
      rec.currency
    ).toUpperCase();
    rec.currency = reportingCurrency;
    if (typeof priceMod.shortName === 'string' && rec.name === rec.name.toUpperCase()) {
      rec.name = priceMod.shortName;
    }
    if (typeof assetProfile.sector === 'string') rec.sector = assetProfile.sector;
    if (typeof assetProfile.industry === 'string') rec.industry = assetProfile.industry;

    const fxQuote = fxSnapshot.ratesByCurrency[reportingCurrency] ?? null;
    const fxRate = fxQuote?.rate ?? null;

    const livePrice = parseYahooField(priceMod.regularMarketPrice) ?? rec.price;
    const prevClose = parseYahooField(priceMod.regularMarketPreviousClose) ?? parseYahooField(summaryDetail.previousClose);
    const changeAbs = parseYahooField(priceMod.regularMarketChange) ?? rec.changeAbs;
    const rawChangePct = parseYahooField(priceMod.regularMarketChangePercent);
    const changePercent =
      rawChangePct !== null ? Number((rawChangePct * 100).toFixed(2)) : rec.changePercent;

    const mcap = parseYahooField(priceMod.marketCap) ?? parseYahooField(summaryDetail.marketCap) ?? rec.marketCap;
    const ev = parseYahooField(keyStats.enterpriseValue);

    const pe = parseYahooField(summaryDetail.trailingPE) ?? rec.pe;
    const fwdPe = parseYahooField(summaryDetail.forwardPE);
    const pb = parseYahooField(keyStats.priceToBook) ?? rec.pb;
    const ps = parseYahooField(summaryDetail.priceToSalesTrailing12Months);
    const evToEbitda = parseYahooField(keyStats.enterpriseToEbitda);
    const peg = parseYahooField(keyStats.pegRatio);

    const rawRoe = parseYahooField(finData.returnOnEquity);
    const roePct = rawRoe !== null ? Number((rawRoe * 100).toFixed(2)) : null;
    const rawRoa = parseYahooField(finData.returnOnAssets);
    const roaPct = rawRoa !== null ? Number((rawRoa * 100).toFixed(2)) : null;
    const rawGrossMargin = parseYahooField(finData.grossMargins);
    const grossMarginPct = rawGrossMargin !== null ? Number((rawGrossMargin * 100).toFixed(2)) : null;
    const rawOpMargin = parseYahooField(finData.operatingMargins);
    const opMarginPct = rawOpMargin !== null ? Number((rawOpMargin * 100).toFixed(2)) : null;
    const rawNetMargin = parseYahooField(finData.profitMargins);
    const netMarginPct = rawNetMargin !== null ? Number((rawNetMargin * 100).toFixed(2)) : null;
    const rawRevGrowth = parseYahooField(finData.revenueGrowth);
    const revGrowthPct = rawRevGrowth !== null ? Number((rawRevGrowth * 100).toFixed(2)) : null;
    const rawEarnGrowth = parseYahooField(finData.earningsGrowth);
    const earnGrowthPct = rawEarnGrowth !== null ? Number((rawEarnGrowth * 100).toFixed(2)) : null;
    const debtToEquity = parseYahooField(finData.debtToEquity);
    const currentRatio = parseYahooField(finData.currentRatio);
    const quickRatio = parseYahooField(finData.quickRatio);
    const rawDivYield = parseYahooField(summaryDetail.dividendYield) ?? parseYahooField(summaryDetail.trailingAnnualDividendYield);
    const divYieldPct = rawDivYield !== null ? Number((rawDivYield * 100).toFixed(2)) : rec.dividendYield;

    const isFinancial = /bank|financial|insurance/i.test(`${rec.sector} ${rec.industry}`);

    // Construct statement blocks (prefer SEC EDGAR XBRL for US GAAP when available, else Yahoo timeseries)
    const buildYahooBlock = (
      statementType: FinancialStatementBlock['statementType'],
      title: string,
      frequency: 'Annual' | 'Quarterly',
      rowDefs: Array<{ key: string; label: string; tsKey: string; unit?: 'INR Cr' | 'INR'; highlight?: boolean }>
    ): FinancialStatementBlock => {
      const periodSet = new Set<string>();
      for (const d of rowDefs) {
        for (const item of tsMap.get(d.tsKey) ?? []) {
          periodSet.add(item.asOfDate);
        }
      }
      const periods = Array.from(periodSet).sort((a, b) => b.localeCompare(a)).slice(0, 5);
      const rows: FinancialLineItem[] = rowDefs.map((d) => {
        const vals: Record<string, number | null> = {};
        const mapByDate = new Map((tsMap.get(d.tsKey) ?? []).map((x) => [x.asOfDate, x.value]));
        for (const p of periods) {
          const raw = mapByDate.get(p);
          vals[p] =
            raw === undefined
              ? null
              : d.unit === 'INR'
                ? Number(raw.toFixed(2))
                : Number((raw / 1e6).toFixed(2)); // Millions in native currency
        }
        return {
          key: d.key,
          label: d.label,
          unit: d.unit ?? 'INR Cr',
          valuesByPeriod: vals,
          isHighlighted: d.highlight,
        };
      });
      return {
        statementType,
        title,
        frequency,
        basis: 'Consolidated',
        periods,
        rows,
        quality: {
          source: `Yahoo Fundamentals (${reportingCurrency} Millions)`,
          reportingPeriod: periods[0] ?? 'Unavailable',
          lastUpdated: new Date().toISOString(),
          frequency,
          unit: `${reportingCurrency} Millions`,
          status: periods.length > 0 ? 'Available' : 'Insufficient data',
        },
      };
    };

    const secStmts = secData?.secStatements;
    const makeSecOrYahooBlock = (
      statementType: FinancialStatementBlock['statementType'],
      title: string,
      frequency: 'Annual' | 'Quarterly',
      secPeriods: string[] | undefined,
      secRows: FinancialLineItem[] | undefined,
      fallbackRows: Parameters<typeof buildYahooBlock>[3]
    ): FinancialStatementBlock => {
      if (secPeriods && secPeriods.length > 0 && secRows && secRows.length > 0) {
        return {
          statementType,
          title,
          frequency,
          basis: 'Consolidated',
          periods: secPeriods,
          rows: secRows,
          quality: {
            source: 'SEC EDGAR XBRL US-GAAP CompanyFacts (USD Millions)',
            reportingPeriod: secPeriods[0],
            lastUpdated: new Date().toISOString(),
            frequency,
            unit: 'USD Millions',
            status: 'Available',
          },
        };
      }
      return buildYahooBlock(statementType, title, frequency, fallbackRows);
    };

    const annualIncome = makeSecOrYahooBlock(
      'income',
      'Consolidated Income Statement (Annual)',
      'Annual',
      secStmts?.annualPeriods,
      secStmts?.annualIncome,
      [
        { key: 'revenue', label: 'Total Revenue', tsKey: 'annualTotalRevenue', highlight: true },
        { key: 'grossProfit', label: 'Gross Profit', tsKey: 'annualGrossProfit' },
        { key: 'operatingIncome', label: 'Operating Income', tsKey: 'annualOperatingIncome', highlight: true },
        { key: 'netIncome', label: 'Net Income', tsKey: 'annualNetIncome', highlight: true },
        { key: 'eps', label: 'Diluted EPS', tsKey: 'annualDilutedEPS', unit: 'INR' },
      ]
    );

    const quarterlyIncome = makeSecOrYahooBlock(
      'income',
      'Consolidated Income Statement (Quarterly)',
      'Quarterly',
      secStmts?.quarterlyPeriods,
      secStmts?.quarterlyIncome,
      [
        { key: 'revenue', label: 'Total Revenue', tsKey: 'quarterlyTotalRevenue', highlight: true },
        { key: 'operatingIncome', label: 'Operating Income', tsKey: 'quarterlyOperatingIncome', highlight: true },
        { key: 'netIncome', label: 'Net Income', tsKey: 'quarterlyNetIncome', highlight: true },
      ]
    );

    const annualBalance = makeSecOrYahooBlock(
      'balance',
      'Consolidated Balance Sheet (Annual)',
      'Annual',
      secStmts?.annualPeriods,
      secStmts?.annualBalance,
      [
        { key: 'totalAssets', label: 'Total Assets', tsKey: 'annualTotalAssets', highlight: true },
        { key: 'cash', label: 'Cash & Equivalents', tsKey: 'annualCashAndCashEquivalents' },
        { key: 'debt', label: 'Total Debt', tsKey: 'annualTotalDebt' },
        { key: 'equity', label: 'Stockholders Equity', tsKey: 'annualStockholdersEquity', highlight: true },
      ]
    );

    const quarterlyBalance = makeSecOrYahooBlock(
      'balance',
      'Consolidated Balance Sheet (Quarterly)',
      'Quarterly',
      secStmts?.quarterlyPeriods,
      secStmts?.quarterlyBalance,
      []
    );

    const annualCashflow = makeSecOrYahooBlock(
      'cashflow',
      'Consolidated Cash Flow Statement (Annual)',
      'Annual',
      secStmts?.annualPeriods,
      secStmts?.annualCashflow,
      [
        { key: 'ocf', label: 'Operating Cash Flow', tsKey: 'annualOperatingCashFlow', highlight: true },
        { key: 'capex', label: 'Capital Expenditure', tsKey: 'annualCapitalExpenditure' },
        { key: 'fcf', label: 'Free Cash Flow', tsKey: 'annualFreeCashFlow', highlight: true },
      ]
    );

    const quarterlyCashflow = makeSecOrYahooBlock(
      'cashflow',
      'Consolidated Cash Flow Statement (Quarterly)',
      'Quarterly',
      secStmts?.quarterlyPeriods,
      secStmts?.quarterlyCashflow,
      []
    );

    const makeRatio = (
      key: string,
      label: string,
      val: number | null,
      suffix: string,
      methodology: string
    ): RatioItem => ({
      key,
      label,
      value: val,
      formatted: val !== null && Number.isFinite(val) ? `${val.toFixed(2)}${suffix}` : 'Unavailable',
      unit: suffix,
      status: val !== null && Number.isFinite(val) ? 'Available' : 'Insufficient data',
      methodology,
    });

    const ratioGroups: RatioCategoryBlock[] = [
      {
        category: 'Profitability',
        items: [
          makeRatio('roe', 'Return on Equity (ROE)', roePct, '%', 'Trailing 12M Net Income / Average Equity'),
          makeRatio('roa', 'Return on Assets (ROA)', roaPct, '%', 'Trailing 12M Operating/Net Income / Total Assets'),
          makeRatio('grossMargin', 'Gross Margin', grossMarginPct, '%', 'Gross Profit / Total Revenue'),
          makeRatio('opMargin', 'Operating Margin', opMarginPct, '%', 'EBIT / Total Revenue'),
          makeRatio('netMargin', 'Net Profit Margin', netMarginPct, '%', 'Net Income / Total Revenue'),
        ],
      },
      {
        category: 'Valuation',
        items: [
          makeRatio('pe', 'Trailing P/E', pe, 'x', 'Price / Trailing 12M Diluted EPS'),
          makeRatio('fwdPe', 'Forward P/E', fwdPe, 'x', 'Price / Consensus Forward EPS'),
          makeRatio('pb', 'Price to Book (P/B)', pb, 'x', 'Price / Book Value Per Share'),
          makeRatio('ps', 'Price to Sales (P/S)', ps, 'x', 'Market Cap / Trailing 12M Revenue'),
          makeRatio('evEbitda', 'EV / EBITDA', evToEbitda, 'x', 'Enterprise Value / Trailing EBITDA'),
          makeRatio('peg', 'PEG Ratio', peg, 'x', 'Forward P/E / Expected EPS Growth'),
          makeRatio('dividendYield', 'Dividend Yield', divYieldPct, '%', 'Annualized Dividend / Share Price'),
        ],
      },
      {
        category: 'Leverage & Solvency',
        items: [
          makeRatio('debtToEquity', 'Debt / Equity', debtToEquity !== null ? Number((debtToEquity / 100).toFixed(2)) : null, 'x', 'Total Debt / Stockholders Equity'),
          makeRatio('revGrowth', 'Revenue Growth (YoY)', revGrowthPct, '%', 'Latest Quarterly YoY Revenue Change'),
          makeRatio('earnGrowth', 'Earnings Growth (YoY)', earnGrowthPct, '%', 'Latest Quarterly YoY Earnings Change'),
        ],
      },
      {
        category: 'Liquidity',
        items: [
          makeRatio('currentRatio', 'Current Ratio', currentRatio, 'x', 'Current Assets / Current Liabilities'),
          makeRatio('quickRatio', 'Quick Ratio', quickRatio, 'x', 'Liquid Current Assets / Current Liabilities'),
        ],
      },
    ];

    const mapHolder = (h: Record<string, unknown>): InstitutionalHolderRow => {
      const pct = parseYahooField(h.pctHeld);
      const chg = parseYahooField(h.pctChange);
      const repRaw = (h.reportDate as { fmt?: string } | undefined)?.fmt ?? null;
      return {
        organization: String(h.organization ?? 'Institutional Holder'),
        pctHeld: pct !== null ? Number((pct * 100).toFixed(2)) : null,
        shares: parseYahooField(h.position),
        reportDate: repRaw,
        pctChange: chg !== null ? Number((chg * 100).toFixed(2)) : null,
      };
    };

    const insidersPctRaw = parseYahooField(majorHolders.insidersPercentHeld);
    const instPctRaw = parseYahooField(majorHolders.institutionsPercentHeld);
    const instFloatRaw = parseYahooField(majorHolders.institutionsFloatPercentHeld);
    const instCountRaw = parseYahooField(majorHolders.institutionsCount);

    const events: CorporateActionItem[] = [];
    const divEvents = chartEvents?.events?.dividends ?? {};
    for (const d of Object.values(divEvents)) {
      if (typeof d?.amount === 'number' && typeof d?.date === 'number') {
        const dt = new Date(d.date * 1000).toISOString().slice(0, 10);
        events.push({
          id: `div-${dt}`,
          type: 'Dividend',
          exDate: dt,
          description: `Cash dividend distribution (${reportingCurrency})`,
          valueText: `${reportingCurrency} ${d.amount.toFixed(4)}`,
          source: 'Exchange / Yahoo Events',
        });
      }
    }
    const splitEvents = chartEvents?.events?.splits ?? {};
    for (const s of Object.values(splitEvents)) {
      if (typeof s?.date === 'number') {
        const dt = new Date(s.date * 1000).toISOString().slice(0, 10);
        events.push({
          id: `spl-${dt}`,
          type: 'Stock Split',
          exDate: dt,
          description: `Stock split adjustment (${s.splitRatio ?? `${s.numerator}:${s.denominator}`})`,
          valueText: s.splitRatio ?? `${s.numerator}:${s.denominator}`,
          source: 'Exchange / Yahoo Events',
        });
      }
    }
    events.sort((a, b) => b.exDate.localeCompare(a.exDate));

    // Peers in same sector & region
    const peerRecords = this.master
      .filter((m) => m.symbol !== rec.symbol && m.flagshipRank !== undefined && m.sector === rec.sector)
      .slice(0, 8);
    if (peerRecords.length > 0) {
      await this.refreshBatchQuotes(peerRecords.map((p) => p.symbol));
    }

    const peerRows: PeerComparisonRow[] = peerRecords.map((p) => ({
      symbol: p.symbol,
      isin: p.currency, // store listing currency cleanly for peer badge
      name: p.name,
      industry: p.industry,
      marketCapCr: p.marketCap ? Number((p.marketCap / 1e9).toFixed(2)) : null, // displayed as $B / native B
      revenueCr: null,
      revenueGrowthPct: p.revenueGrowth,
      ebitdaMarginPct: null,
      netMarginPct: null,
      roePct: p.roe,
      rocePct: null,
      debtToEquity: null,
      pe: p.pe,
      pb: p.pb,
    }));

    const medianPe = computeMedian(peerRows.map((r) => r.pe));
    const medianPb = computeMedian(peerRows.map((r) => r.pb));

    const hqParts = [assetProfile.city, assetProfile.state, assetProfile.country].filter(
      (x): x is string => typeof x === 'string' && x.trim().length > 0
    );

    const exDivDateObj = calEvents.exDividendDate as { fmt?: string } | undefined;
    const divRate = parseYahooField(summaryDetail.dividendRate);

    return {
      security: this.toSummary(rec, fxSnapshot.ratesByCurrency),
      fxQuote,
      companyProfile: {
        description: typeof assetProfile.longBusinessSummary === 'string' ? assetProfile.longBusinessSummary : null,
        headquarters: hqParts.length > 0 ? hqParts.join(', ') : rec.country,
        country: typeof assetProfile.country === 'string' ? assetProfile.country : rec.country,
        website: typeof assetProfile.website === 'string' ? assetProfile.website : null,
        fullTimeEmployees: typeof assetProfile.fullTimeEmployees === 'number' ? assetProfile.fullTimeEmployees : null,
        sicDescription: secData?.sicDescription ?? null,
        fiscalYearEnd: secData?.fiscalYearEnd ?? null,
        isBankOrFinancial: isFinancial,
        quality: {
          source: secData?.companyName ? 'SEC EDGAR Submissions + Yahoo Asset Profile' : 'Yahoo Finance Asset Profile',
          reportingPeriod: new Date().toISOString().slice(0, 10),
          lastUpdated: new Date().toISOString(),
          frequency: 'Periodic Master Sync',
          unit: 'Corporate Metadata',
          status: 'Available',
        },
      },
      marketMetrics: {
        price: livePrice,
        priceInr: convertAmountToInr(livePrice, fxRate),
        changeAbs,
        changePercent,
        previousClose: prevClose,
        open: parseYahooField(priceMod.regularMarketOpen) ?? parseYahooField(summaryDetail.open),
        dayHigh: parseYahooField(priceMod.regularMarketDayHigh) ?? parseYahooField(summaryDetail.dayHigh),
        dayLow: parseYahooField(priceMod.regularMarketDayLow) ?? parseYahooField(summaryDetail.dayLow),
        marketCap: mcap,
        marketCapInrCr: convertRawMarketCapToInrCr(mcap, fxRate),
        enterpriseValue: ev,
        enterpriseValueInrCr: convertRawMarketCapToInrCr(ev, fxRate),
        week52High: parseYahooField(summaryDetail.fiftyTwoWeekHigh) ?? rec.week52High,
        week52Low: parseYahooField(summaryDetail.fiftyTwoWeekLow) ?? rec.week52Low,
        volume: parseYahooField(priceMod.regularMarketVolume) ?? rec.volume,
        avgVolume: parseYahooField(summaryDetail.averageVolume),
        beta: parseYahooField(keyStats.beta),
        epsTtm: parseYahooField(keyStats.trailingEps),
        bookValuePerShare: parseYahooField(keyStats.bookValue),
        reportingCurrency,
        feedStatus: livePrice !== null ? (rec.quoteStatus === 'unquoted' ? 'closed' : rec.quoteStatus) : 'unavailable',
        lastUpdated: new Date().toISOString(),
      },
      statements: {
        reportingCurrency,
        annualIncome,
        quarterlyIncome,
        annualBalance,
        quarterlyBalance,
        annualCashflow,
        quarterlyCashflow,
        dataSourceNote: secStmts
          ? 'Primary GAAP figures sourced from SEC EDGAR XBRL CompanyFacts in USD Millions; supplementary figures in original reporting currency.'
          : `Financial figures presented in ${reportingCurrency} Millions from latest reported exchange filings.`,
      },
      ratios: {
        isFinancialSector: isFinancial,
        groups: ratioGroups,
        quality: {
          source: 'Yahoo QuoteSummary + SEC EDGAR Fundamentals',
          reportingPeriod: annualIncome.periods[0] ?? 'TTM',
          lastUpdated: new Date().toISOString(),
          frequency: 'Quarterly',
          unit: 'Ratio / %',
          status: 'Available',
        },
      },
      valuation: {
        currentMultiples: ratioGroups[1].items,
        peerBenchmarks: {
          peerCount: peerRows.length,
          medianPe,
          medianPb,
          medianDivYield: null,
          sectorName: rec.sector,
        },
        quality: {
          source: 'Market Valuation & Peer Group Medians',
          reportingPeriod: new Date().toISOString().slice(0, 10),
          lastUpdated: new Date().toISOString(),
          frequency: 'Daily',
          unit: 'Multiples',
          status: 'Available',
        },
      },
      ownership: {
        promoterPct: insidersPctRaw !== null ? Number((insidersPctRaw * 100).toFixed(2)) : null,
        institutionsPct: instPctRaw !== null ? Number((instPctRaw * 100).toFixed(2)) : null,
        institutionsFloatPct: instFloatRaw !== null ? Number((instFloatRaw * 100).toFixed(2)) : null,
        institutionsCount: instCountRaw,
        publicAndOtherPct:
          insidersPctRaw !== null && instPctRaw !== null
            ? Number(Math.max(0, 100 - (insidersPctRaw + instPctRaw) * 100).toFixed(2))
            : null,
        topInstitutions: instOwnership.slice(0, 10).map(mapHolder),
        topMutualFunds: fundOwnership.slice(0, 10).map(mapHolder),
        historicalAvailabilityNote: 'Institutional 13F & fund ownership derived from latest SEC/exchange holdings reports.',
        pledgeAvailabilityNote: 'Insider pledge tracking is specific to Indian SEBI disclosures; see Form 4 / 13D/13G filings for US issuers.',
        quality: {
          source: rec.cik ? 'SEC 13F Institutional Filings & Yahoo Ownership' : 'Exchange Institutional Ownership Disclosures',
          reportingPeriod: new Date().toISOString().slice(0, 10),
          lastUpdated: new Date().toISOString(),
          frequency: 'Quarterly',
          unit: '% Held',
          status: instOwnership.length > 0 || instPctRaw !== null ? 'Available' : 'Insufficient data',
        },
      },
      corporateActions: {
        events: events.slice(0, 20),
        upcomingExDividendDate: exDivDateObj?.fmt ?? null,
        upcomingDividendRate: divRate,
        quality: {
          source: 'Exchange Dividend & Split History',
          reportingPeriod: '5Y History',
          lastUpdated: new Date().toISOString(),
          frequency: 'Event-Driven',
          unit: reportingCurrency,
          status: events.length > 0 ? 'Available' : 'Insufficient data',
        },
      },
      filings: {
        cik: rec.cik ?? null,
        items: secData?.filings ?? [],
        quality: {
          source: rec.cik ? 'SEC EDGAR Submissions Archive' : 'Non-US Exchange Regulatory Filings',
          reportingPeriod: secData?.filings?.[0]?.filingDate ?? 'Latest',
          lastUpdated: new Date().toISOString(),
          frequency: 'Event-Driven',
          unit: 'EDGAR Filings',
          status: rec.cik && (secData?.filings?.length ?? 0) > 0 ? 'Available' : rec.cik ? 'Insufficient data' : 'Not applicable',
          note: rec.cik
            ? 'Direct authoritative links to official 10-K, 10-Q, 8-K, Proxy, and Form 4 filings on SEC.gov.'
            : 'SEC EDGAR filings apply to US-registered issuers and foreign ADRs; non-US domestic listings report via home exchanges.',
        },
      },
      peers: {
        sectorName: rec.sector,
        currency: reportingCurrency,
        rows: peerRows,
        quality: {
          source: 'Global Flagship Sector Peer Group',
          reportingPeriod: new Date().toISOString().slice(0, 10),
          lastUpdated: new Date().toISOString(),
          frequency: 'Daily',
          unit: reportingCurrency,
          status: peerRows.length > 0 ? 'Available' : 'Insufficient data',
        },
      },
    };
  }
}

export const globalEquityService = new GlobalEquityService();
