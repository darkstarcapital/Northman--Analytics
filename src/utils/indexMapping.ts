const INDIAN_ID_TO_SLUG: Record<string, string> = {
  nifty50: 'nifty-50',
  sensex: 'bse-sensex',
  banknifty: 'nifty-bank',
  niftyit: 'nifty-it',
  niftynext50: 'nifty-next-50',
  nifty100: 'nifty-100',
  midcap50: 'nifty-midcap-50',
  midcap100: 'nifty-midcap-100',
  smallcap100: 'nifty-smallcap-100',
  nifty500: 'nifty-500',
  cnxauto: 'nifty-auto',
  cnxpharma: 'nifty-pharma',
  cnxenergy: 'nifty-energy',
  cnxmetal: 'nifty-metal',
  cnxfmcg: 'nifty-fmcg',
  cnxinfra: 'nifty-infra',
  cnxrealty: 'nifty-realty',
  cnxpsubank: 'nifty-psu-bank',
  cnxmedia: 'nifty-media',
  cnxfin: 'nifty-financial-services',
  indiavix: 'india-vix',
};

const GLOBAL_INDEX_IDS = new Set([
  'sp500',
  'nasdaq',
  'nasdaq100',
  'dow',
  'russell2000',
  'ftse100',
  'dax',
  'cac40',
  'smi',
  'nikkei225',
  'hangseng',
  'asx200',
  'tsx',
]);

const SYMBOL_TO_ROUTE: Record<string, string> = {
  'NIFTY 50': '/markets/indices/nifty-50',
  'NIFTY 50 INDEX': '/markets/indices/nifty-50',
  SENSEX: '/markets/indices/bse-sensex',
  'BSE SENSEX': '/markets/indices/bse-sensex',
  'BANK NIFTY': '/markets/indices/nifty-bank',
  'NIFTY BANK': '/markets/indices/nifty-bank',
  'NIFTY IT': '/markets/indices/nifty-it',
  'NIFTY NEXT 50': '/markets/indices/nifty-next-50',
  'NIFTY 100': '/markets/indices/nifty-100',
  'NIFTY MIDCAP 50': '/markets/indices/nifty-midcap-50',
  'NIFTY MIDCAP 100': '/markets/indices/nifty-midcap-100',
  'NIFTY SMLCAP 100': '/markets/indices/nifty-smallcap-100',
  'NIFTY SMALLCAP 100': '/markets/indices/nifty-smallcap-100',
  'NIFTY 500': '/markets/indices/nifty-500',
  'NIFTY AUTO': '/markets/indices/nifty-auto',
  'NIFTY PHARMA': '/markets/indices/nifty-pharma',
  'NIFTY ENERGY': '/markets/indices/nifty-energy',
  'NIFTY METAL': '/markets/indices/nifty-metal',
  'NIFTY FMCG': '/markets/indices/nifty-fmcg',
  'NIFTY INFRA': '/markets/indices/nifty-infra',
  'NIFTY REALTY': '/markets/indices/nifty-realty',
  'NIFTY PSU BANK': '/markets/indices/nifty-psu-bank',
  'S&P 500': '/global/indices/sp500',
  NASDAQ: '/global/indices/nasdaq',
  'NASDAQ COMPOSITE': '/global/indices/nasdaq',
  'NASDAQ 100': '/global/indices/nasdaq100',
  'DOW 30': '/global/indices/dow',
  'DOW JONES': '/global/indices/dow',
  'RUSSELL 2000': '/global/indices/russell2000',
  'FTSE 100': '/global/indices/ftse100',
  'DAX 40': '/global/indices/dax',
  'CAC 40': '/global/indices/cac40',
  SMI: '/global/indices/smi',
  'NIKKEI 225': '/global/indices/nikkei225',
  'HANG SENG': '/global/indices/hangseng',
  'ASX 200': '/global/indices/asx200',
  'TSX COMP': '/global/indices/tsx',
  'NM-DEF': '/index/defense',
  'NM-BNK': '/index/bank',
  'NM-IT': '/index/it',
};

export function resolveBenchmarkIndexRoute(
  idOrSlug?: string,
  symbol?: string,
  regionHint?: string
): string {
  const cleanId = (idOrSlug ?? '').trim().toLowerCase();
  if (cleanId === 'defense' || cleanId === 'bank' || cleanId === 'it') {
    return `/index/${cleanId}`;
  }
  if (INDIAN_ID_TO_SLUG[cleanId]) {
    return `/markets/indices/${INDIAN_ID_TO_SLUG[cleanId]}`;
  }
  if (GLOBAL_INDEX_IDS.has(cleanId)) {
    return `/global/indices/${cleanId}`;
  }
  const cleanSym = (symbol ?? '').trim().toUpperCase();
  if (SYMBOL_TO_ROUTE[cleanSym]) {
    return SYMBOL_TO_ROUTE[cleanSym];
  }
  if (cleanId) {
    return regionHint === 'Global'
      ? `/global/indices/${encodeURIComponent(cleanId)}`
      : `/markets/indices/${encodeURIComponent(cleanId)}`;
  }
  return '/markets?tab=indices';
}
