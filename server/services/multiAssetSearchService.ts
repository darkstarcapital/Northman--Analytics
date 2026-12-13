import { searchUnifiedResearchEquities } from './unifiedSearchService.ts';
import { mutualFundService } from './mutualFundService.ts';
import { etfResearchService } from './etfResearchService.ts';
import { debtSecuritiesService } from './debtSecuritiesService.ts';
import type { MultiAssetSearchHit } from '../../src/types/multiAsset.ts';

export async function searchAllAssetClasses(qRaw: string, limit = 16): Promise<MultiAssetSearchHit[]> {
  const q = qRaw.trim();
  if (!q) return [];

  const perClass = Math.max(3, Math.ceil(limit / 4));
  const [eqRes, mfRes, etfRes, debtRes] = await Promise.allSettled([
    searchUnifiedResearchEquities({ q, market: 'all', limit: perClass }),
    mutualFundService.queryDirectory({ q, plan: 'All', option: 'All', page: 1, pageSize: perClass }),
    etfResearchService.queryDirectory({ q, page: 1, pageSize: perClass }),
    debtSecuritiesService.queryDirectory({ q, page: 1, pageSize: perClass }),
  ]);

  const hits: MultiAssetSearchHit[] = [];

  if (eqRes.status === 'fulfilled') {
    for (const eq of eqRes.value.items) {
      const pct = eq.changePercent;
      hits.push({
        id: `eq-${eq.id}`,
        assetClass: 'equity',
        title: `${eq.symbol} — ${eq.name}`,
        subtitle: `${eq.exchange} · ${eq.country} · ${eq.industry}`,
        identifier: eq.routeSymbol,
        badge: eq.market === 'india' ? 'IN EQUITY' : 'GLOBAL EQUITY',
        route:
          eq.market === 'india'
            ? `/stocks/${encodeURIComponent(eq.routeSymbol)}`
            : `/global/stocks/${encodeURIComponent(eq.routeSymbol)}`,
        metricRight:
          eq.price !== null
            ? `${eq.currency === 'INR' ? '₹' : `${eq.currency} `}${eq.price.toFixed(2)}`
            : null,
        metricSub: pct !== null ? `${pct > 0 ? '+' : ''}${pct.toFixed(2)}%` : null,
        tone: pct === null ? 'neutral' : pct >= 0 ? 'green' : 'red',
      });
    }
  }

  if (mfRes.status === 'fulfilled') {
    for (const mf of mfRes.value.items) {
      hits.push({
        id: `mf-${mf.schemeCode}`,
        assetClass: 'mutual_fund',
        title: mf.schemeName,
        subtitle: `${mf.amcName} · ${mf.sebiCategory} · ${mf.plan} ${mf.option}`,
        identifier: mf.schemeCode,
        badge: 'MUTUAL FUND',
        route: `/asset-intelligence/mutual-funds/${encodeURIComponent(mf.schemeCode)}`,
        metricRight: mf.nav !== null ? `₹${mf.nav.toFixed(2)}` : null,
        metricSub: mf.navDate ?? `#${mf.schemeCode}`,
        tone: 'neutral',
      });
    }
  }

  if (etfRes.status === 'fulfilled') {
    for (const etf of etfRes.value.items) {
      const pct = etf.changePercent;
      hits.push({
        id: `etf-${etf.isin}`,
        assetClass: 'etf',
        title: `${etf.symbol} — ${etf.name}`,
        subtitle: `${etf.category} · ${etf.isin}`,
        identifier: etf.symbol,
        badge: 'ETF',
        route: `/asset-intelligence/etfs/${encodeURIComponent(etf.symbol)}`,
        metricRight:
          etf.marketPrice !== null
            ? `₹${etf.marketPrice.toFixed(2)}`
            : etf.officialNav !== null
              ? `NAV ₹${etf.officialNav.toFixed(2)}`
              : null,
        metricSub: pct !== null ? `${pct > 0 ? '+' : ''}${pct.toFixed(2)}%` : etf.officialNavDate ?? null,
        tone: pct === null ? 'neutral' : pct >= 0 ? 'green' : 'red',
      });
    }
  }

  if (debtRes.status === 'fulfilled') {
    for (const d of debtRes.value.items) {
      hits.push({
        id: `debt-${d.isin}`,
        assetClass: 'debt',
        title: `${d.isin} — ${d.name}`,
        subtitle: `${d.category} · ${d.issuerName}`,
        identifier: d.isin,
        badge: d.category.toUpperCase(),
        route: `/asset-intelligence/debt/${encodeURIComponent(d.isin)}`,
        metricRight: d.couponRatePct !== null ? `${d.couponRatePct.toFixed(2)}% Cpn` : 'Zero-Cpn',
        metricSub: d.maturityDate ? `Mat ${d.maturityDate}` : null,
        tone: 'neutral',
      });
    }
  }

  // Exact ISIN / ticker / scheme code matches first
  const qUpper = q.toUpperCase();
  hits.sort((a, b) => {
    const aExact = a.identifier.toUpperCase() === qUpper ? 1 : 0;
    const bExact = b.identifier.toUpperCase() === qUpper ? 1 : 0;
    return bExact - aExact;
  });

  return hits.slice(0, limit);
}
