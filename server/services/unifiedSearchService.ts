import { globalEquityService } from './globalEquityService.ts';
import { securityMaster } from './securityMaster.ts';
import { filterAndSortUniverseStocks } from '../../src/utils/financialCalculations.ts';

export type ResearchMarketScope = 'all' | 'india' | 'us' | 'other-intl';

export interface UnifiedResearchSearchItem {
  id: string;
  market: 'india' | 'global';
  regionLabel: string;
  country: string;
  symbol: string;
  routeSymbol: string;
  name: string;
  exchange: string;
  identifierTag: string;
  sector: string;
  industry: string;
  currency: string;
  price: number | null;
  priceInr: number | null;
  changePercent: number | null;
}

export interface UnifiedResearchSearchResponse {
  market: ResearchMarketScope;
  totalMatching: number;
  items: UnifiedResearchSearchItem[];
  facets: {
    exchanges: string[];
    industries: string[];
  };
}

export async function searchUnifiedResearchEquities(params: {
  q?: string;
  market?: ResearchMarketScope;
  exchange?: string;
  industry?: string;
  limit?: number;
}): Promise<UnifiedResearchSearchResponse> {
  const market: ResearchMarketScope = params.market ?? 'all';
  const q = (params.q ?? '').trim();
  const exchangeFilter = params.exchange && params.exchange !== 'All' ? params.exchange : undefined;
  const industryFilter = params.industry && params.industry !== 'All' ? params.industry : undefined;
  const limit = Math.min(40, Math.max(8, params.limit ?? 18));

  const needIndia = market === 'all' || market === 'india';
  const needGlobal = market === 'all' || market === 'us' || market === 'other-intl';

  await Promise.all([
    needIndia ? securityMaster.ensureInitialized() : Promise.resolve(),
    needGlobal ? globalEquityService.ensureInitialized() : Promise.resolve(),
  ]);

  const results: UnifiedResearchSearchItem[] = [];
  const exchangeSet = new Set<string>();
  const industrySet = new Set<string>();

  if (needIndia) {
    const allIndia = securityMaster.getAllRecordsWithLiveQuotes();
    const matchedIndia = filterAndSortUniverseStocks(allIndia, {
      q: q || undefined,
      exchange:
        exchangeFilter === 'NSE' || exchangeFilter === 'BSE' || exchangeFilter === 'Both'
          ? exchangeFilter
          : 'All',
      industry: industryFilter,
      status: 'ActiveOnly',
      sortBy: 'marketCapCr',
      sortDir: 'desc',
    });

    exchangeSet.add('NSE');
    exchangeSet.add('BSE');
    for (const r of allIndia.slice(0, 600)) {
      if (r.industry) industrySet.add(r.industry);
    }

    const rawIndiaSlice = matchedIndia.slice(0, market === 'india' ? limit : Math.ceil(limit / 2));
    // Hydrate visible slice quotes via Yahoo only if lacking Upstox V3 quote or fundamental market cap
    await securityMaster.enrichRecordsWithQuotes(rawIndiaSlice, true);
    const indiaSlice = rawIndiaSlice.map((r) => securityMaster.findByIdentifierSync(r.isin) ?? r);

    for (const r of indiaSlice) {
      if (exchangeFilter && exchangeFilter !== 'NSE' && exchangeFilter !== 'BSE' && exchangeFilter !== 'NSE·BSE') {
        continue;
      }
      if (industryFilter && r.industry !== industryFilter) continue;
      results.push({
        id: `IN:${r.isin}`,
        market: 'india',
        regionLabel: 'India',
        country: 'India',
        symbol: r.primarySymbol,
        routeSymbol: r.primarySymbol,
        name: r.name,
        exchange: r.exchanges === 'Both' ? 'NSE·BSE' : r.exchanges,
        identifierTag: r.bseCode ? `${r.isin} · BSE ${r.bseCode}` : r.isin,
        sector: r.sector,
        industry: r.industry,
        currency: 'INR',
        price: r.price,
        priceInr: r.price,
        changePercent: r.changePercent,
      });
    }
  }

  if (needGlobal) {
    const globalRegion =
      market === 'us' ? 'us' : 'all';
    const globalRes = await globalEquityService.queryGlobalUniverse({
      q: q || undefined,
      region: globalRegion,
      exchange:
        exchangeFilter && exchangeFilter !== 'NSE' && exchangeFilter !== 'BSE' && exchangeFilter !== 'NSE·BSE'
          ? exchangeFilter
          : undefined,
      sortBy: 'marketCap',
      sortDir: 'desc',
      page: 1,
      pageSize: market === 'all' ? Math.ceil(limit / 2) + 8 : limit + 8,
    });

    for (const ex of globalRes.facets.exchanges) {
      exchangeSet.add(ex);
    }

    const globalItems = globalRes.items
      .filter((g) => {
        if (market === 'other-intl' && g.region === 'us') return false;
        if (industryFilter && g.industry !== industryFilter && g.sector !== industryFilter) {
          return false;
        }
        if (g.industry) industrySet.add(g.industry);
        return true;
      })
      .slice(0, market === 'all' ? Math.ceil(limit / 2) : limit);

    for (const g of globalItems) {
      results.push({
        id: `GL:${g.symbol}`,
        market: 'global',
        regionLabel: g.country,
        country: g.country,
        symbol: g.displayTicker,
        routeSymbol: g.symbol,
        name: g.name,
        exchange: g.exchange,
        identifierTag: g.cik ? `CIK ${g.cik}` : g.country,
        sector: g.sector,
        industry: g.industry,
        currency: g.currency,
        price: g.price,
        priceInr: g.priceInr,
        changePercent: g.changePercent,
      });
    }
  }

  // Exact symbol matches rank first when user types a ticker
  if (q) {
    const qUpper = q.toUpperCase();
    results.sort((a, b) => {
      const aExact = a.symbol.toUpperCase() === qUpper || a.routeSymbol.toUpperCase() === qUpper ? 1 : 0;
      const bExact = b.symbol.toUpperCase() === qUpper || b.routeSymbol.toUpperCase() === qUpper ? 1 : 0;
      if (aExact !== bExact) return bExact - aExact;
      const aStarts = a.symbol.toUpperCase().startsWith(qUpper) || a.name.toUpperCase().startsWith(qUpper) ? 1 : 0;
      const bStarts = b.symbol.toUpperCase().startsWith(qUpper) || b.name.toUpperCase().startsWith(qUpper) ? 1 : 0;
      return bStarts - aStarts;
    });
  }

  return {
    market,
    totalMatching: results.length,
    items: results.slice(0, limit),
    facets: {
      exchanges: Array.from(exchangeSet).sort(),
      industries: Array.from(industrySet).sort().slice(0, 80),
    },
  };
}
