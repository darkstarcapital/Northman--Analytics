import type { ChartPreferences } from '../../types/paper';

export const DEFAULT_CHART_PREFS: ChartPreferences = {
  chartStyle: 'candlestick',
  timeframe: '1D',
  indicators: [
    { id: 'sma-20', type: 'SMA', enabled: true, period: 20, color: '#3185FF' },
    { id: 'ema-50', type: 'EMA', enabled: false, period: 50, color: '#F5B942' },
    { id: 'vwap', type: 'VWAP', enabled: false, period: 14, color: '#A855F7' },
    { id: 'bollinger', type: 'BOLLINGER', enabled: false, period: 20, stdDev: 2, color: '#38BDF8' },
    { id: 'volume', type: 'VOLUME', enabled: true, period: 1, color: '#00D084' },
    { id: 'rsi', type: 'RSI', enabled: false, period: 14, color: '#F5B942' },
    { id: 'macd', type: 'MACD', enabled: false, period: 12, fastPeriod: 12, slowPeriod: 26, signalPeriod: 9, color: '#00D084' },
    { id: 'atr', type: 'ATR', enabled: false, period: 14, color: '#FF4567' },
  ],
  drawings: [],
};
