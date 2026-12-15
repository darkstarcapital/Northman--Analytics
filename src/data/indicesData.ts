import type {
  Constituent,
  IndexId,
  MarketTickerItem,
  NorthManIndexData,
  RiskFactorNode,
  SeriesPoint,
  Timeframe,
} from '../types/terminal.ts';

/**
 * Deterministic curve builder anchored strictly to documented start/end
 * index levels and intraday Open/Low/High/Close values (zero Math.random).
 */
function buildDeterministicSeries(
  points: { time: string; ratio: number; benchRatio: number }[],
  startVal: number,
  endVal: number,
  benchStart: number,
  benchEnd: number
): SeriesPoint[] {
  return points.map((p) => ({
    time: p.time,
    value: Number((startVal + (endVal - startVal) * p.ratio).toFixed(2)),
    benchmark: Number((benchStart + (benchEnd - benchStart) * p.benchRatio).toFixed(2)),
  }));
}

function buildIntradaySeries(
  open: number,
  low: number,
  high: number,
  close: number
): SeriesPoint[] {
  const times = [
    '2026-12-08T09:15:00Z',
    '2026-12-08T09:45:00Z',
    '2026-12-08T10:15:00Z',
    '2026-12-08T10:45:00Z',
    '2026-12-08T11:15:00Z',
    '2026-12-08T11:45:00Z',
    '2026-12-08T12:15:00Z',
    '2026-12-08T12:45:00Z',
    '2026-12-08T13:15:00Z',
    '2026-12-08T13:45:00Z',
    '2026-12-08T14:15:00Z',
    '2026-12-08T14:45:00Z',
    '2026-12-08T15:15:00Z',
    '2026-12-08T15:30:00Z',
  ];
  const levels = [
    open,
    open + (low - open) * 0.65,
    low,
    low + (open - low) * 0.85,
    open + (high - open) * 0.35,
    open + (high - open) * 0.55,
    open + (high - open) * 0.42,
    open + (high - open) * 0.72,
    high,
    high - (high - close) * 0.45,
    open + (close - open) * 0.68,
    open + (close - open) * 0.82,
    open + (close - open) * 0.94,
    close,
  ];
  // Convert to ISO date/time strings compatible with lightweight-charts UTCTimestamp or business day
  const baseEpoch = Math.floor(Date.UTC(2026, 11, 8, 9, 15, 0) / 1000);
  return times.map((_, idx) => ({
    time: String(baseEpoch + idx * 1800),
    value: Number(levels[idx].toFixed(2)),
  }));
}

function buildMultiHorizonSeries(
  currentValue: number,
  return1Y: number,
  benchmarkReturn1Y: number
): Record<'1W' | '1M' | '3M' | '6M' | '1Y' | '3Y' | 'ALL', SeriesPoint[]> {
  const start1Y = currentValue / (1 + return1Y / 100);
  const benchEnd = 100 + benchmarkReturn1Y;
  const benchStart = 100;

  const monthlyNodes = [
    { time: '2025-12-08', ratio: 0.0, benchRatio: 0.0 },
    { time: '2026-01-08', ratio: 0.06, benchRatio: 0.08 },
    { time: '2026-02-08', ratio: 0.03, benchRatio: 0.04 },
    { time: '2026-03-08', ratio: 0.14, benchRatio: 0.15 },
    { time: '2026-04-08', ratio: 0.24, benchRatio: 0.26 },
    { time: '2026-05-08', ratio: 0.21, benchRatio: 0.22 },
    { time: '2026-06-08', ratio: 0.35, benchRatio: 0.34 },
    { time: '2026-07-08', ratio: 0.48, benchRatio: 0.45 },
    { time: '2026-08-08', ratio: 0.56, benchRatio: 0.52 },
    { time: '2026-09-08', ratio: 0.64, benchRatio: 0.61 },
    { time: '2026-10-08', ratio: 0.78, benchRatio: 0.75 },
    { time: '2026-11-08', ratio: 0.89, benchRatio: 0.88 },
    { time: '2026-12-08', ratio: 1.0, benchRatio: 1.0 },
  ];

  const series1Y = buildDeterministicSeries(
    monthlyNodes,
    start1Y,
    currentValue,
    benchStart,
    benchEnd
  );

  const series6M = series1Y.slice(-7);
  const series3M = series1Y.slice(-4);

  const weeklyNodes = [
    { time: '2026-12-02', ratio: 0.94, benchRatio: 0.96 },
    { time: '2026-12-03', ratio: 0.955, benchRatio: 0.968 },
    { time: '2026-12-04', ratio: 0.95, benchRatio: 0.972 },
    { time: '2026-12-05', ratio: 0.978, benchRatio: 0.985 },
    { time: '2026-12-06', ratio: 0.986, benchRatio: 0.991 },
    { time: '2026-12-08', ratio: 1.0, benchRatio: 1.0 },
  ];

  const monthNodes = [
    { time: '2026-11-09', ratio: 0.89, benchRatio: 0.88 },
    { time: '2026-11-13', ratio: 0.91, benchRatio: 0.90 },
    { time: '2026-11-18', ratio: 0.905, benchRatio: 0.915 },
    { time: '2026-11-23', ratio: 0.935, benchRatio: 0.94 },
    { time: '2026-11-28', ratio: 0.955, benchRatio: 0.96 },
    { time: '2026-12-03', ratio: 0.972, benchRatio: 0.98 },
    { time: '2026-12-08', ratio: 1.0, benchRatio: 1.0 },
  ];

  const multiYearNodes = [
    { time: '2024-10-18', ratio: -0.45, benchRatio: -0.35 },
    { time: '2025-01-18', ratio: -0.31, benchRatio: -0.22 },
    { time: '2025-04-18', ratio: -0.18, benchRatio: -0.12 },
    { time: '2025-07-18', ratio: -0.07, benchRatio: -0.05 },
    { time: '2025-10-18', ratio: -0.02, benchRatio: -0.01 },
    ...monthlyNodes,
  ];

  const series3Y = buildDeterministicSeries(
    multiYearNodes,
    start1Y,
    currentValue,
    benchStart,
    benchEnd
  );

  return {
    '1W': buildDeterministicSeries(weeklyNodes, start1Y, currentValue, benchStart, benchEnd),
    '1M': buildDeterministicSeries(monthNodes, start1Y, currentValue, benchStart, benchEnd),
    '3M': series3M,
    '6M': series6M,
    '1Y': series1Y,
    '3Y': series3Y,
    ALL: series3Y,
  };
}

export const DEFENSE_CONSTITUENTS: Constituent[] = [
  { symbol: 'HAL', name: 'Hindustan Aeronautics', price: 4215.40, changePercent: 3.14, changeAbs: 128.35, weight: 19.45, marketCapCr: 281900, category: 'Core Defence', pe: 36.2, sector: 'Aerospace & Defence', indexId: 'defense' },
  { symbol: 'BEL', name: 'Bharat Electronics', price: 287.65, changePercent: 2.67, changeAbs: 7.48, weight: 15.80, marketCapCr: 210200, category: 'Core Defence', pe: 43.1, sector: 'Defence Electronics', indexId: 'defense' },
  { symbol: 'SOLARINDS', name: 'Solar Industries India', price: 9840.00, changePercent: 0.74, changeAbs: 72.25, weight: 9.64, marketCapCr: 89050, category: 'Strategic Defence', pe: 74.5, sector: 'Ammunition & Explosives', indexId: 'defense' },
  { symbol: 'MAZDOCK', name: 'Mazagon Dock Shipbuilders', price: 2290.15, changePercent: -0.95, changeAbs: -21.95, weight: 9.10, marketCapCr: 92340, category: 'Core Defence', pe: 35.8, sector: 'Naval Shipbuilding', indexId: 'defense' },
  { symbol: 'BHARATFORG', name: 'Bharat Forge', price: 1348.50, changePercent: 0.92, changeAbs: 12.30, weight: 7.70, marketCapCr: 64480, category: 'Strategic Defence', pe: 48.0, sector: 'Artillery & Forgings', indexId: 'defense' },
  { symbol: 'BDL', name: 'Bharat Dynamics', price: 1124.80, changePercent: 1.12, changeAbs: 12.45, weight: 6.42, marketCapCr: 41230, category: 'Core Defence', pe: 61.4, sector: 'Missile Systems', indexId: 'defense' },
  { symbol: 'COCHINSHIP', name: 'Cochin Shipyard', price: 1542.60, changePercent: -1.20, changeAbs: -18.75, weight: 5.85, marketCapCr: 40580, category: 'Core Defence', pe: 49.2, sector: 'Naval Shipbuilding', indexId: 'defense' },
  { symbol: 'BEML', name: 'BEML Limited', price: 3895.00, changePercent: 1.48, changeAbs: 56.80, weight: 4.35, marketCapCr: 16220, category: 'Core Defence', pe: 51.6, sector: 'Armoured Mobility', indexId: 'defense' },
  { symbol: 'DATAPATTNS', name: 'Data Patterns (India)', price: 2418.90, changePercent: 1.95, changeAbs: 46.25, weight: 3.92, marketCapCr: 13540, category: 'Core Defence', pe: 63.8, sector: 'Avionics & Radar', indexId: 'defense' },
  { symbol: 'GRSE', name: 'Garden Reach Shipbuilders', price: 1685.20, changePercent: -0.62, changeAbs: -10.50, weight: 3.28, marketCapCr: 19305, category: 'Core Defence', pe: 47.5, sector: 'Naval Shipbuilding', indexId: 'defense' },
  { symbol: 'ASTRAMICRO', name: 'Astra Microwave Products', price: 812.45, changePercent: 0.88, changeAbs: 7.10, weight: 2.65, marketCapCr: 7710, category: 'Strategic Defence', pe: 54.3, sector: 'RF & Microwave Systems', indexId: 'defense' },
  { symbol: 'ZENTEC', name: 'Zen Technologies', price: 1845.30, changePercent: 2.04, changeAbs: 36.90, weight: 2.40, marketCapCr: 16650, category: 'Core Defence', pe: 66.2, sector: 'Simulators & Anti-Drone', indexId: 'defense' },
  { symbol: 'MTARTECH', name: 'MTAR Technologies', price: 1690.75, changePercent: -0.44, changeAbs: -7.45, weight: 1.85, marketCapCr: 5200, category: 'Strategic Defence', pe: 59.1, sector: 'Precision Engineering', indexId: 'defense' },
  { symbol: 'MIDHANI', name: 'Mishra Dhatu Nigam', price: 364.20, changePercent: 0.41, changeAbs: 1.50, weight: 1.44, marketCapCr: 6820, category: 'Strategic Defence', pe: 52.4, sector: 'Superalloys & Titanium', indexId: 'defense' },
  { symbol: 'PARAS', name: 'Paras Defence & Space Tech', price: 1038.10, changePercent: 1.36, changeAbs: 13.95, weight: 1.25, marketCapCr: 4180, category: 'Core Defence', pe: 71.0, sector: 'Optronics & Space', indexId: 'defense' },
  { symbol: 'LT', name: 'Larsen & Toubro (Defence Div.)', price: 3642.00, changePercent: 0.55, changeAbs: 19.90, weight: 2.15, marketCapCr: 500600, category: 'Non-core', pe: 34.8, sector: 'Heavy Engineering', indexId: 'defense' },
  { symbol: 'ASHOKLEY', name: 'Ashok Leyland (Mobility)', price: 224.90, changePercent: -0.31, changeAbs: -0.70, weight: 1.45, marketCapCr: 66020, category: 'Non-core', pe: 23.4, sector: 'Logistics Vehicles', indexId: 'defense' },
  { symbol: 'DCXINDIA', name: 'DCX Systems', price: 332.50, changePercent: 0.72, changeAbs: 2.38, weight: 1.30, marketCapCr: 3705, category: 'Non-core', pe: 41.2, sector: 'Cable Harnesses & Integration', indexId: 'defense' },
];

export const BANK_CONSTITUENTS: Constituent[] = [
  { symbol: 'HDFCBANK', name: 'HDFC Bank', price: 1742.30, changePercent: 1.14, changeAbs: 19.65, weight: 21.85, marketCapCr: 1328500, category: 'Private Banks', pe: 19.4, sector: 'Private Sector Bank', indexId: 'bank' },
  { symbol: 'ICICIBANK', name: 'ICICI Bank', price: 1245.60, changePercent: 0.87, changeAbs: 10.75, weight: 16.40, marketCapCr: 878400, category: 'Private Banks', pe: 18.9, sector: 'Private Sector Bank', indexId: 'bank' },
  { symbol: 'SBIN', name: 'State Bank of India', price: 824.50, changePercent: 0.52, changeAbs: 4.25, weight: 8.92, marketCapCr: 735800, category: 'PSU Banks', pe: 10.6, sector: 'Public Sector Bank', indexId: 'bank' },
  { symbol: 'KOTAKBANK', name: 'Kotak Mahindra Bank', price: 1785.40, changePercent: -0.82, changeAbs: -14.75, weight: 6.15, marketCapCr: 354900, category: 'Private Banks', pe: 19.8, sector: 'Private Sector Bank', indexId: 'bank' },
  { symbol: 'AXISBANK', name: 'Axis Bank', price: 1156.20, changePercent: -0.45, changeAbs: -5.20, weight: 5.10, marketCapCr: 357800, category: 'Private Banks', pe: 13.7, sector: 'Private Sector Bank', indexId: 'bank' },
  { symbol: 'BAJFINANCE', name: 'Bajaj Finance', price: 6915.00, changePercent: 0.64, changeAbs: 43.95, weight: 5.45, marketCapCr: 428100, category: 'NBFCs', pe: 27.6, sector: 'Consumer Finance NBFC', indexId: 'bank' },
  { symbol: 'INDUSINDBK', name: 'IndusInd Bank', price: 1012.80, changePercent: -0.68, changeAbs: -6.95, weight: 4.18, marketCapCr: 78900, category: 'Private Banks', pe: 9.8, sector: 'Private Sector Bank', indexId: 'bank' },
  { symbol: 'BANKBARODA', name: 'Bank of Baroda', price: 248.35, changePercent: 0.48, changeAbs: 1.18, weight: 4.12, marketCapCr: 128400, category: 'PSU Banks', pe: 7.2, sector: 'Public Sector Bank', indexId: 'bank' },
  { symbol: 'PNB', name: 'Punjab National Bank', price: 106.40, changePercent: 0.38, changeAbs: 0.40, weight: 3.65, marketCapCr: 122300, category: 'PSU Banks', pe: 8.1, sector: 'Public Sector Bank', indexId: 'bank' },
  { symbol: 'CANBK', name: 'Canara Bank', price: 103.85, changePercent: -0.24, changeAbs: -0.25, weight: 3.20, marketCapCr: 94200, category: 'PSU Banks', pe: 6.9, sector: 'Public Sector Bank', indexId: 'bank' },
  { symbol: 'FEDERALBNK', name: 'Federal Bank', price: 204.60, changePercent: 0.78, changeAbs: 1.58, weight: 3.15, marketCapCr: 50150, category: 'Private Banks', pe: 12.4, sector: 'Private Sector Bank', indexId: 'bank' },
  { symbol: 'IDFCFIRSTB', name: 'IDFC First Bank', price: 65.40, changePercent: -0.35, changeAbs: -0.23, weight: 2.95, marketCapCr: 47850, category: 'Private Banks', pe: 17.5, sector: 'Private Sector Bank', indexId: 'bank' },
  { symbol: 'AUBANK', name: 'AU Small Finance Bank', price: 598.75, changePercent: 0.42, changeAbs: 2.50, weight: 2.72, marketCapCr: 44500, category: 'Private Banks', pe: 22.1, sector: 'Small Finance Bank', indexId: 'bank' },
  { symbol: 'CHOLAFIN', name: 'Cholamandalam Investment', price: 1294.00, changePercent: 0.56, changeAbs: 7.20, weight: 2.55, marketCapCr: 108700, category: 'NBFCs', pe: 28.4, sector: 'Asset Finance NBFC', indexId: 'bank' },
  { symbol: 'SHRIRAMFIN', name: 'Shriram Finance', price: 2985.50, changePercent: 0.71, changeAbs: 21.05, weight: 2.40, marketCapCr: 112100, category: 'NBFCs', pe: 14.3, sector: 'Commercial Vehicle NBFC', indexId: 'bank' },
  { symbol: 'UNIONBANK', name: 'Union Bank of India', price: 121.30, changePercent: -0.18, changeAbs: -0.22, weight: 2.11, marketCapCr: 92600, category: 'PSU Banks', pe: 6.8, sector: 'Public Sector Bank', indexId: 'bank' },
  { symbol: 'INDIANB', name: 'Indian Bank', price: 548.90, changePercent: 0.31, changeAbs: 1.70, weight: 1.60, marketCapCr: 73900, category: 'PSU Banks', pe: 7.9, sector: 'Public Sector Bank', indexId: 'bank' },
  { symbol: 'JIOFIN', name: 'Jio Financial Services', price: 326.80, changePercent: 0.25, changeAbs: 0.81, weight: 3.50, marketCapCr: 207600, category: 'NBFCs', pe: 118.2, sector: 'Financial Services NBFC', indexId: 'bank' },
];

export const IT_CONSTITUENTS: Constituent[] = [
  { symbol: 'INFY', apiTicker: 'NSE_EQ|INE009A01021', isin: 'INE009A01021', name: 'Infosys', price: 1450.00, changePercent: 1.20, changeAbs: 17.20, weight: 30.00, marketCapCr: 601900, category: 'IT Software & Consulting', pe: 26.4, sector: 'IT Services & Consulting', indexId: 'it' },
  { symbol: 'TCS', apiTicker: 'NSE_EQ|INE467B01029', isin: 'INE467B01029', name: 'Tata Consultancy Services', price: 3800.00, changePercent: 0.80, changeAbs: 30.15, weight: 20.11, marketCapCr: 1374800, category: 'IT Software & Consulting', pe: 28.9, sector: 'IT Services & Consulting', indexId: 'it' },
  { symbol: 'HCLTECH', apiTicker: 'NSE_EQ|INE860A01027', isin: 'INE860A01027', name: 'HCL Technologies', price: 1350.00, changePercent: -0.50, changeAbs: -6.78, weight: 11.89, marketCapCr: 366300, category: 'IT Software & Consulting', pe: 23.1, sector: 'IT Services & Consulting', indexId: 'it' },
  { symbol: 'TECHM', apiTicker: 'NSE_EQ|INE669C01036', isin: 'INE669C01036', name: 'Tech Mahindra', price: 1200.00, changePercent: 2.10, changeAbs: 24.68, weight: 9.65, marketCapCr: 117300, category: 'IT Software & Consulting', pe: 34.2, sector: 'IT Services & Telecom', indexId: 'it' },
  { symbol: 'COFORGE', apiTicker: 'NSE_EQ|INE591G01025', isin: 'INE591G01025', name: 'Coforge', price: 5400.00, changePercent: 1.50, changeAbs: 79.80, weight: 7.61, marketCapCr: 36100, category: 'Engineering R&D', pe: 42.8, sector: 'Digital Engineering', indexId: 'it' },
  { symbol: 'PERSISTENT', apiTicker: 'NSE_EQ|INE262H01021', isin: 'INE262H01021', name: 'Persistent Systems', price: 3900.00, changePercent: -1.10, changeAbs: -43.38, weight: 5.79, marketCapCr: 60120, category: 'Engineering R&D', pe: 51.4, sector: 'Digital Product Engineering', indexId: 'it' },
  { symbol: 'WIPRO', apiTicker: 'NSE_EQ|INE075A01022', isin: 'INE075A01022', name: 'Wipro', price: 450.00, changePercent: 0.30, changeAbs: 1.35, weight: 4.51, marketCapCr: 235200, category: 'IT Software & Consulting', pe: 21.7, sector: 'IT Services & Consulting', indexId: 'it' },
  { symbol: 'LTIM', apiTicker: 'NSE_EQ|INE214T01019', isin: 'INE214T01019', name: 'LTIMindtree', price: 5500.00, changePercent: -0.80, changeAbs: -44.35, weight: 3.39, marketCapCr: 162800, category: 'IT-Enabled Services', pe: 34.6, sector: 'Enterprise Cloud & IT', indexId: 'it' },
  { symbol: 'MPHASIS', apiTicker: 'NSE_EQ|INE356A01018', isin: 'INE356A01018', name: 'Mphasis', price: 2400.00, changePercent: 1.00, changeAbs: 23.76, weight: 2.34, marketCapCr: 45400, category: 'IT-Enabled Services', pe: 29.3, sector: 'BFSI Tech Services', indexId: 'it' },
  { symbol: 'OFSS', apiTicker: 'NSE_EQ|INE881D01027', isin: 'INE881D01027', name: 'Oracle Financial Services Software', price: 7500.00, changePercent: 0.20, changeAbs: 14.97, weight: 2.03, marketCapCr: 65050, category: 'IT-Enabled Services', pe: 29.8, sector: 'Banking Software Products', indexId: 'it' },
  { symbol: 'TATAELXSI', apiTicker: 'NSE_EQ|INE670A01012', isin: 'INE670A01012', name: 'Tata Elxsi', price: 7200.00, changePercent: -2.30, changeAbs: -169.50, weight: 1.09, marketCapCr: 44840, category: 'Engineering R&D', pe: 54.1, sector: 'Embedded & Design ER&D', indexId: 'it' },
  { symbol: 'SAGILITY', apiTicker: 'NSE_EQ|INE0EW2601015', isin: 'INE0EW2601015', name: 'Sagility', price: 45.00, changePercent: 4.10, changeAbs: 1.77, weight: 0.85, marketCapCr: 21060, category: 'IT-Enabled Services', pe: 31.5, sector: 'Healthcare BPM Services', indexId: 'it' },
  { symbol: 'KPITTECH', apiTicker: 'NSE_EQ|INE04I401011', isin: 'INE04I401011', name: 'KPIT Technologies', price: 1500.00, changePercent: -1.50, changeAbs: -22.84, weight: 0.74, marketCapCr: 41120, category: 'Engineering R&D', pe: 56.8, sector: 'Automotive Software ER&D', indexId: 'it' },
];

export const NORTHMAN_INDICES_SEED: Record<IndexId, NorthManIndexData> = {
  defense: {
    id: 'defense',
    name: 'NorthMan Defense Index',
    shortName: 'Defense Index',
    tagline: "India's Next Gen Defence Index",
    description:
      'Free-float market-cap weighted benchmark tracking aerospace, naval shipbuilding, missile systems, and strategic defence electronics companies across Indian equity markets.',
    accentColor: 'green',
    value: 12699.95,
    changeAbs: 230.40,
    changePercent: 1.84,
    intradayHigh: 12800.00,
    intradayLow: 12500.00,
    open: 12600.00,
    prevClose: 12469.55,
    constituentCount: 36,
    loadedConstituentCount: DEFENSE_CONSTITUENTS.length,
    totalMarketCapCr: 842650,
    indexPE: 34.5,
    launchDate: '18-Oct-2024',
    weightingMethod: 'Free-Float Market Cap',
    marketStatus: 'snapshot',
    lastUpdated: '2026-12-08T10:00:00.000Z',
    breakdown: [
      { name: 'Core Defence', weight: 65, color: '#00D084', count: 22 },
      { name: 'Strategic Defence', weight: 23, color: '#3185FF', count: 9 },
      { name: 'Non-core', weight: 12, color: '#686E76', count: 5 },
    ],
    benchmarkName: 'NIFTY 50',
    benchmarkAlpha1Y: 12.7,
    indexReturn1Y: 24.7,
    benchmarkReturn1Y: 12.0,
    benchmarkSeries: [
      { label: 'Jan', indexReturn: 100.0, benchmarkReturn: 100.0 },
      { label: 'Feb', indexReturn: 101.4, benchmarkReturn: 100.6 },
      { label: 'Mar', indexReturn: 103.2, benchmarkReturn: 101.8 },
      { label: 'Apr', indexReturn: 106.5, benchmarkReturn: 103.1 },
      { label: 'May', indexReturn: 108.1, benchmarkReturn: 104.0 },
      { label: 'Jun', indexReturn: 111.4, benchmarkReturn: 105.6 },
      { label: 'Jul', indexReturn: 114.8, benchmarkReturn: 107.2 },
      { label: 'Aug', indexReturn: 117.2, benchmarkReturn: 108.5 },
      { label: 'Sep', indexReturn: 119.5, benchmarkReturn: 109.7 },
      { label: 'Oct', indexReturn: 122.1, benchmarkReturn: 110.8 },
      { label: 'Nov', indexReturn: 124.7, benchmarkReturn: 112.0 },
    ],
    intelligenceMetrics: [
      { label: 'Total Market Cap', value: '₹8,42,650 Cr' },
      { label: 'Constituents', value: '36', subtext: `${DEFENSE_CONSTITUENTS.length} active tracked` },
      { label: 'Top 5 Weightage', value: '61.69%', subtext: '+0.21% vs prev. rebalance', tone: 'positive' },
      { label: 'Defense Revenue (Avg.)', value: '48.32%', subtext: '+1.15% YoY', tone: 'positive' },
      { label: 'Total Return (2Y)', value: '+24.77%', tone: 'positive' },
      { label: 'Methodology', value: 'Free-Float Market Cap' },
      { label: 'Launch Date', value: '18-Oct-2024' },
      { label: 'Index P/E', value: '34.5x' },
      { label: 'Total Defence Revenue', value: '₹42,650 Cr' },
      { label: 'Avg Defence Rev. Growth', value: '+12.5%', tone: 'positive' },
    ],
    historyByTimeframe: {
      '1D': buildIntradaySeries(12600.00, 12500.00, 12800.00, 12699.95),
      ...buildMultiHorizonSeries(12699.95, 24.77, 12.0),
    },
    constituents: DEFENSE_CONSTITUENTS,
    methodology: {
      eligibility: [
        'Listed on NSE with minimum 6-month trading history and verified institutional liquidity.',
        'Derives verifiable defence, aerospace, naval shipbuilding, or strategic systems revenue.',
        'Minimum free-float market capitalisation threshold of ₹1,500 Cr at semi-annual review.',
      ],
      construction:
        'Constituents are classified into Core Defence (>50% defence revenue), Strategic Defence (20%–50% or critical supply chain), and Non-core (<20% strategic contractors).',
      weighting:
        'Free-float market capitalization weighted with single-constituent capping applied at semi-annual rebalancing to control concentration risk.',
      rebalancing:
        'Semi-annual reconstitution in March and September with quarterly share-count and corporate-action adjustments.',
      calculation:
        'Laspeyres chained price-return methodology anchored to Base Value 10,000.00 on 18-Oct-2024.',
      baseDate: '18-Oct-2024',
      baseValue: 10000,
    },
  },
  bank: {
    id: 'bank',
    name: 'NorthMan Bank Index',
    shortName: 'Bank Index',
    tagline: "India's Next Gen Banking Index",
    description:
      'Institutional benchmark spanning scheduled private sector banks, public sector lenders, and systemically important NBFCs across India.',
    accentColor: 'blue',
    value: 12500.00,
    changeAbs: 180.50,
    changePercent: 1.45,
    intradayHigh: 12600.00,
    intradayLow: 12350.00,
    open: 12400.00,
    prevClose: 12319.50,
    constituentCount: 18,
    loadedConstituentCount: BANK_CONSTITUENTS.length,
    totalMarketCapCr: 1245300,
    indexPE: 22.8,
    launchDate: '18-Oct-2024',
    weightingMethod: 'Free-Float Market Cap',
    marketStatus: 'snapshot',
    lastUpdated: '2026-12-08T10:00:00.000Z',
    breakdown: [
      { name: 'Private Banks', weight: 65, color: '#00D084', count: 8 },
      { name: 'PSU Banks', weight: 23, color: '#3185FF', count: 6 },
      { name: 'NBFCs', weight: 12, color: '#686E76', count: 4 },
    ],
    benchmarkName: 'NIFTY 50',
    benchmarkAlpha1Y: 6.45,
    indexReturn1Y: 18.45,
    benchmarkReturn1Y: 12.0,
    benchmarkSeries: [
      { label: 'Jan', indexReturn: 100.0, benchmarkReturn: 100.0 },
      { label: 'Feb', indexReturn: 101.2, benchmarkReturn: 100.6 },
      { label: 'Mar', indexReturn: 102.9, benchmarkReturn: 101.8 },
      { label: 'Apr', indexReturn: 104.8, benchmarkReturn: 103.1 },
      { label: 'May', indexReturn: 106.1, benchmarkReturn: 104.0 },
      { label: 'Jun', indexReturn: 108.5, benchmarkReturn: 105.6 },
      { label: 'Jul', indexReturn: 111.2, benchmarkReturn: 107.2 },
      { label: 'Aug', indexReturn: 113.0, benchmarkReturn: 108.5 },
      { label: 'Sep', indexReturn: 114.9, benchmarkReturn: 109.7 },
      { label: 'Oct', indexReturn: 116.8, benchmarkReturn: 110.8 },
      { label: 'Nov', indexReturn: 118.45, benchmarkReturn: 112.0 },
    ],
    intelligenceMetrics: [
      { label: 'Total Market Cap', value: '₹12,45,300 Cr' },
      { label: 'Constituents', value: '18' },
      { label: 'Top 5 Weightage', value: '58.42%', subtext: '+0.12% vs prev. rebalance', tone: 'positive' },
      { label: 'Banking Revenue (Avg.)', value: '52.10%', subtext: '+0.85% YoY', tone: 'positive' },
      { label: 'Total Return (2Y)', value: '+18.45%', tone: 'positive' },
      { label: 'Methodology', value: 'Free-Float Market Cap' },
      { label: 'Launch Date', value: '18-Oct-2024' },
      { label: 'Index P/E', value: '22.8x' },
      { label: 'Total Banking Revenue', value: '₹85,200 Cr' },
      { label: 'Avg Revenue Growth', value: '+14.2%', tone: 'positive' },
    ],
    historyByTimeframe: {
      '1D': buildIntradaySeries(12400.00, 12350.00, 12600.00, 12500.00),
      ...buildMultiHorizonSeries(12500.00, 18.45, 12.0),
    },
    constituents: BANK_CONSTITUENTS,
    methodology: {
      eligibility: [
        'Scheduled commercial banks, small finance banks, and RBI-registered NBFCs listed on NSE.',
        'Minimum average daily turnover and institutional F&O / delivery liquidity.',
        'Net NPA and capital adequacy filters monitored during semi-annual review.',
      ],
      construction:
        'Segmented across Private Sector Banks (65% target band), Public Sector Banks (23%), and Diversified NBFCs (12%).',
      weighting:
        'Free-float market capitalization weighted with top-constituent caps to prevent single-lender dominance.',
      rebalancing:
        'Semi-annual reconstitution with continuous corporate action adjustments for mergers and capital raises.',
      calculation:
        'Laspeyres chained index level calibrated to 10,000.00 base on 18-Oct-2024.',
      baseDate: '18-Oct-2024',
      baseValue: 10000,
    },
  },
  it: {
    id: 'it',
    name: 'NorthMan IT Index',
    shortName: 'IT Index',
    tagline: "India's Premier IT Index",
    description:
      'Capped free-float benchmark capturing Indian enterprise IT consulting, engineering R&D, and technology-enabled business services leaders.',
    accentColor: 'blue',
    value: 15420.50,
    changeAbs: 325.40,
    changePercent: 2.15,
    intradayHigh: 15500.00,
    intradayLow: 15200.00,
    open: 15300.00,
    prevClose: 15095.10,
    constituentCount: 13,
    loadedConstituentCount: IT_CONSTITUENTS.length,
    totalMarketCapCr: 1244000,
    indexPE: 28.4,
    launchDate: 'TBD',
    weightingMethod: 'Free-Float Market Cap',
    marketStatus: 'snapshot',
    lastUpdated: '2026-12-08T10:00:00.000Z',
    breakdown: [
      { name: 'IT Software & Consulting', weight: 75, color: '#00D084', count: 5 },
      { name: 'Engineering R&D', weight: 17, color: '#3185FF', count: 4 },
      { name: 'IT-Enabled Services', weight: 8, color: '#686E76', count: 4 },
    ],
    benchmarkName: 'NIFTY 50',
    benchmarkAlpha1Y: 13.7,
    indexReturn1Y: 25.7,
    benchmarkReturn1Y: 12.0,
    benchmarkSeries: [
      { label: 'Jan', indexReturn: 100.0, benchmarkReturn: 100.0 },
      { label: 'Feb', indexReturn: 101.8, benchmarkReturn: 100.6 },
      { label: 'Mar', indexReturn: 104.2, benchmarkReturn: 101.8 },
      { label: 'Apr', indexReturn: 107.1, benchmarkReturn: 103.1 },
      { label: 'May', indexReturn: 109.6, benchmarkReturn: 104.0 },
      { label: 'Jun', indexReturn: 112.4, benchmarkReturn: 105.6 },
      { label: 'Jul', indexReturn: 115.9, benchmarkReturn: 107.2 },
      { label: 'Aug', indexReturn: 118.4, benchmarkReturn: 108.5 },
      { label: 'Sep', indexReturn: 120.7, benchmarkReturn: 109.7 },
      { label: 'Oct', indexReturn: 123.1, benchmarkReturn: 110.8 },
      { label: 'Nov', indexReturn: 125.7, benchmarkReturn: 112.0 },
    ],
    intelligenceMetrics: [
      { label: 'Total Market Cap', value: '₹12,44,000 Cr' },
      { label: 'Constituents', value: '13' },
      { label: 'Top 3 Weightage', value: '62.00%', subtext: 'Capped', tone: 'neutral' },
      { label: 'IT Software & Consulting', value: '75.12%', subtext: '+0.5% weight shift', tone: 'positive' },
      { label: 'Total Return (2Y)', value: '+18.20%', tone: 'positive' },
      { label: 'Methodology', value: 'Free-Float Market Cap' },
      { label: 'Launch Date', value: 'TBD' },
      { label: 'Index P/E', value: '28.4x' },
      { label: 'F&O Coverage', value: '100%' },
      { label: 'Sector Coverage', value: '>85%' },
    ],
    historyByTimeframe: {
      '1D': buildIntradaySeries(15300.00, 15200.00, 15500.00, 15420.50),
      ...buildMultiHorizonSeries(15420.50, 25.7, 12.0),
    },
    constituents: IT_CONSTITUENTS,
    methodology: {
      eligibility: [
        '13 liquid Indian technology leaders covering >85% of listed IT sector free-float market cap.',
        '100% derivative (F&O) market eligibility for core tier-1 constituents.',
        'Sub-sector classification across IT Software & Consulting, Engineering R&D, and ITES.',
      ],
      construction:
        'Captures large-cap enterprise consulting alongside high-growth ER&D and vertical software specialists.',
      weighting:
        'Free-float market capitalization with Top 3 combined weight capped at 62.00% and single-stock ceiling at 30.00%.',
      rebalancing:
        'Quarterly capping checks in March, June, September, and December.',
      calculation:
        'Free-float adjusted Laspeyres price-return formula using NSE closing/last-traded prices.',
      baseDate: 'Base Period (Pre-Launch)',
      baseValue: 10000,
    },
  },
};

export const REFERENCE_MARKET_TICKERS: MarketTickerItem[] = [
  { id: 'nifty50', symbol: 'NIFTY 50', name: 'NSE Nifty 50', region: 'India', value: 24356.75, changeAbs: 162.10, changePercent: 0.67, status: 'snapshot' },
  { id: 'sensex', symbol: 'SENSEX', name: 'BSE Sensex', region: 'India', value: 80214.32, changeAbs: 430.80, changePercent: 0.54, status: 'snapshot' },
  { id: 'banknifty', symbol: 'BANK NIFTY', name: 'Nifty Bank', region: 'India', value: 52184.40, changeAbs: 412.20, changePercent: 0.80, status: 'snapshot' },
  { id: 'niftyit', symbol: 'NIFTY IT', name: 'Nifty IT', region: 'India', value: 43210.15, changeAbs: 540.60, changePercent: 1.27, status: 'snapshot' },
  { id: 'sp500', symbol: 'S&P 500', name: 'US S&P 500', region: 'Global', value: 6051.25, changeAbs: 15.10, changePercent: 0.25, status: 'snapshot', currency: 'USD' },
  { id: 'nasdaq', symbol: 'NASDAQ', name: 'NASDAQ Composite', region: 'Global', value: 19735.10, changeAbs: 112.40, changePercent: 0.57, status: 'snapshot', currency: 'USD' },
  { id: 'ftse100', symbol: 'FTSE 100', name: 'UK FTSE 100', region: 'Global', value: 8349.15, changeAbs: -12.30, changePercent: -0.15, status: 'snapshot', currency: 'GBP' },
  { id: 'nikkei225', symbol: 'NIKKEI 225', name: 'Japan Nikkei 225', region: 'Global', value: 39160.50, changeAbs: 68.40, changePercent: 0.18, status: 'snapshot', currency: 'JPY' },
];

export const ALL_CONSTITUENTS: Constituent[] = [
  ...DEFENSE_CONSTITUENTS,
  ...BANK_CONSTITUENTS,
  ...IT_CONSTITUENTS,
];

export const RISKRAY_TAXONOMY: RiskFactorNode[] = [
  {
    id: 'rr-u-01',
    name: 'Earnings Quality & Accrual Divergence',
    layer: 'Universal',
    category: 'Financial Integrity',
    description: 'Measures divergence between operating cash flows and reported net profit across trailing 8 quarters.',
    applicableSectors: ['All Listed Equities'],
    evidenceSources: ['Cash Flow Statements', 'Audited Quarterly Filings'],
  },
  {
    id: 'rr-u-02',
    name: 'Leverage & Debt Service Coverage',
    layer: 'Universal',
    category: 'Balance Sheet Solvency',
    description: 'Evaluates Net Debt/EBITDA trajectory, interest coverage resilience, and near-term refinancing walls.',
    applicableSectors: ['All Listed Equities'],
    evidenceSources: ['Balance Sheet Schedules', 'Credit Rating Disclosures'],
  },
  {
    id: 'rr-u-03',
    name: 'Promoter Pledge & Governance Overhang',
    layer: 'Universal',
    category: 'Corporate Governance',
    description: 'Tracks pledged promoter shareholding, related-party transaction intensity, and auditor qualification flags.',
    applicableSectors: ['All Listed Equities'],
    evidenceSources: ['Exchange Shareholding Pattern', 'Annual Governance Report'],
  },
  {
    id: 'rr-c-01',
    name: 'Customer & Geographic Revenue Concentration',
    layer: 'Conditional',
    category: 'Revenue Durability',
    description: 'Triggered when top-5 clients or a single export geography accounts for >35% of consolidated revenue.',
    applicableSectors: ['IT Services', 'ER&D', 'Defence Components'],
    evidenceSources: ['Segment Disclosures', 'Investor Presentations'],
  },
  {
    id: 'rr-c-02',
    name: 'Foreign Exchange & Margin Sensitivity',
    layer: 'Conditional',
    category: 'Macro Exposure',
    description: 'Evaluates unhedged USD/EUR export receivables or imported raw material sensitivity to currency swings.',
    applicableSectors: ['IT Services', 'Aerospace & Defence'],
    evidenceSources: ['FX Hedging Notes', 'Cost of Goods Disclosures'],
  },
  {
    id: 'rr-i-01',
    name: 'Order Book Execution & Sovereign Procurement Lag',
    layer: 'Industry-Specific',
    category: 'Defence & Aerospace',
    description: 'Captures ministry acceptance delays, milestone payment concentration, and single-buyer budgetary dependency.',
    applicableSectors: ['Core Defence', 'Naval Shipbuilding', 'Missile Systems'],
    evidenceSources: ['Order Book Backlog Filings', 'MoD Procurement Releases'],
  },
  {
    id: 'rr-i-02',
    name: 'Credit Cycle Slippage & NIM Compression',
    layer: 'Industry-Specific',
    category: 'Banking & NBFCs',
    description: 'Monitors unsecured retail slippage trends, CASA deposit migration, and RBI regulatory risk-weight shifts.',
    applicableSectors: ['Private Banks', 'PSU Banks', 'NBFCs'],
    evidenceSources: ['Pillar 3 Disclosures', 'RBI Financial Stability Reports'],
  },
  {
    id: 'rr-i-03',
    name: 'AI Delivery Cannibalisation & Attrition Wage Inflation',
    layer: 'Industry-Specific',
    category: 'IT & Engineering R&D',
    description: 'Assesses fixed-price contract compression, bench utilization, and US/EU discretionary enterprise IT spend.',
    applicableSectors: ['IT Software & Consulting', 'Engineering R&D'],
    evidenceSources: ['TCV Deal Wins', 'Headcount & Utilization Metrics'],
  },
];

export const DATA_TIMESTAMPS = {
  referenceSnapshotIso: '2026-12-08T10:00:00.000Z',
};
