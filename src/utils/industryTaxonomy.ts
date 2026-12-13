import type { IndustryClassification, MarketCapCategory } from '../types/equity.ts';
import type { IndexId } from '../types/terminal.ts';

export function slugifyIndustry(value: string): string {
  return value
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function classifyMarketCap(marketCapCr: number | null | undefined): MarketCapCategory {
  if (marketCapCr === null || marketCapCr === undefined || !Number.isFinite(marketCapCr) || marketCapCr <= 0) {
    return 'Unclassified';
  }
  if (marketCapCr >= 20000) return 'Large Cap';
  if (marketCapCr >= 5000) return 'Mid Cap';
  if (marketCapCr >= 500) return 'Small Cap';
  return 'Micro Cap';
}

interface HierarchyRule {
  pattern: RegExp;
  macroSector: string;
  sector: string;
  industry: string;
  basicIndustry: string;
}

const YAHOO_AND_KEYWORD_RULES: HierarchyRule[] = [
  // Defence & Aerospace
  {
    pattern: /aerospace|defence|defense|ammunition|naval|shipbuild|missile|avionic|radar|artillery|anti-drone|simulators|optronics/i,
    macroSector: 'Industrials',
    sector: 'Capital Goods',
    industry: 'Aerospace & Defense',
    basicIndustry: 'Aerospace & Defence Systems',
  },
  // Banking
  {
    pattern: /banks\s*-\s*regional|public sector bank|private sector bank|small finance bank|commercial bank|\bbanking\b|\bbank\b/i,
    macroSector: 'Financial Services',
    sector: 'Financial Services',
    industry: 'Banking',
    basicIndustry: 'Scheduled Commercial Banks',
  },
  // NBFCs & Financial Services
  {
    pattern: /credit services|mortgage|consumer finance|asset finance|vehicle finance|capital markets|financial data|asset management|nbfc|broking|exchange|fintech/i,
    macroSector: 'Financial Services',
    sector: 'Financial Services',
    industry: 'Financial Institutions & NBFCs',
    basicIndustry: 'Non-Banking Financial Companies',
  },
  // Insurance
  {
    pattern: /insurance/i,
    macroSector: 'Financial Services',
    sector: 'Financial Services',
    industry: 'Insurance',
    basicIndustry: 'Life & General Insurance',
  },
  // IT Services, Software & ER&D
  {
    pattern: /information technology|it services|software|engineering r&d|er&d|digital engineering|bpm|enterprise cloud|internet content/i,
    macroSector: 'Information Technology',
    sector: 'Information Technology',
    industry: 'IT Services & Software',
    basicIndustry: 'Computers - Software & Consulting',
  },
  // Semiconductors & Electronics
  {
    pattern: /semiconductor|electronic components|consumer electronics|precision engineering/i,
    macroSector: 'Information Technology',
    sector: 'Information Technology',
    industry: 'Electronics & Semiconductors',
    basicIndustry: 'Electronic Systems & Components',
  },
  // Pharma & Healthcare
  {
    pattern: /drug manufacturers|pharmaceutical|biotechnology|diagnostics|medical|healthcare|hospital/i,
    macroSector: 'Healthcare',
    sector: 'Healthcare',
    industry: 'Pharmaceuticals & Healthcare',
    basicIndustry: 'Pharmaceuticals & Medical Care',
  },
  // Automobiles & Auto Ancillaries
  {
    pattern: /auto manufacturers|auto parts|automobile|two wheelers|commercial vehicles|tyres|tractors|logistics vehicles/i,
    macroSector: 'Consumer Discretionary',
    sector: 'Automobile & Auto Components',
    industry: 'Automobiles & Auto Components',
    basicIndustry: 'Passenger, Commercial & Auto Parts',
  },
  // Energy: Oil, Gas, Refining & Power
  {
    pattern: /oil & gas|refining|exploration|integrated oil|utilities|renewable|power|solar|energy/i,
    macroSector: 'Energy',
    sector: 'Oil, Gas & Utilities',
    industry: 'Oil, Gas & Consumable Fuels',
    basicIndustry: 'Integrated Energy & Power Utilities',
  },
  // Metals & Mining
  {
    pattern: /steel|aluminum|aluminium|copper|gold|zinc|mining|metals|superalloys|titanium|coal/i,
    macroSector: 'Commodities',
    sector: 'Metals, Mining & Materials',
    industry: 'Metals & Mining',
    basicIndustry: 'Ferrous, Non-Ferrous & Minerals',
  },
  // Chemicals & Fertilizers
  {
    pattern: /chemicals|specialty chemicals|petrochemicals|fertilizers|agrochemicals|explosives/i,
    macroSector: 'Commodities',
    sector: 'Chemicals',
    industry: 'Chemicals & Petrochemicals',
    basicIndustry: 'Specialty & Industrial Chemicals',
  },
  // FMCG & Consumer Staples
  {
    pattern: /packaged foods|beverages|household|personal products|tobacco|fmcg|consumer defensive|agricultural|sugar|tea|dairy/i,
    macroSector: 'Fast Moving Consumer Goods',
    sector: 'Fast Moving Consumer Goods',
    industry: 'Consumer Staples & Food',
    basicIndustry: 'Packaged Foods, Personal Care & Beverages',
  },
  // Infrastructure, Construction & Capital Goods
  {
    pattern: /engineering & construction|heavy electrical|machinery|building materials|cement|infrastructure|railroads|ports|airports|heavy engineering|industrial/i,
    macroSector: 'Industrials',
    sector: 'Construction & Capital Goods',
    industry: 'Infrastructure & Engineering',
    basicIndustry: 'EPC, Cement & Heavy Engineering',
  },
  // Telecom & Media
  {
    pattern: /telecom|wireless|broadcasting|entertainment|media|publishing/i,
    macroSector: 'Telecommunication & Media',
    sector: 'Telecommunication',
    industry: 'Telecom Services & Media',
    basicIndustry: 'Telecom Carriers & Digital Media',
  },
  // Real Estate & Hospitality
  {
    pattern: /real estate|realty|resorts|hotels|restaurants|lodging|retail|apparel|textile|footwear/i,
    macroSector: 'Consumer Discretionary',
    sector: 'Realty, Hospitality & Retail',
    industry: 'Real Estate & Consumer Services',
    basicIndustry: 'Property Development, Hotels & Retail',
  },
  // Logistics & Transport
  {
    pattern: /marine shipping|airlines|freight|logistics|courier|transport/i,
    macroSector: 'Services',
    sector: 'Transport & Logistics',
    industry: 'Logistics & Transportation',
    basicIndustry: 'Shipping, Aviation & Surface Freight',
  },
];

const YAHOO_SECTOR_FALLBACK: Record<string, { macroSector: string; sector: string; industry: string }> = {
  'Financial Services': { macroSector: 'Financial Services', sector: 'Financial Services', industry: 'Banking & Finance' },
  Technology: { macroSector: 'Information Technology', sector: 'Information Technology', industry: 'IT Services & Software' },
  Industrials: { macroSector: 'Industrials', sector: 'Capital Goods', industry: 'Industrial Manufacturing' },
  Healthcare: { macroSector: 'Healthcare', sector: 'Healthcare', industry: 'Pharmaceuticals & Healthcare' },
  'Consumer Cyclical': { macroSector: 'Consumer Discretionary', sector: 'Consumer Services', industry: 'Consumer Discretionary' },
  'Consumer Defensive': { macroSector: 'Fast Moving Consumer Goods', sector: 'Fast Moving Consumer Goods', industry: 'Consumer Staples & Food' },
  Energy: { macroSector: 'Energy', sector: 'Oil, Gas & Utilities', industry: 'Oil, Gas & Consumable Fuels' },
  'Basic Materials': { macroSector: 'Commodities', sector: 'Materials', industry: 'Chemicals & Metals' },
  Utilities: { macroSector: 'Energy', sector: 'Utilities', industry: 'Power Generation & Distribution' },
  'Communication Services': { macroSector: 'Telecommunication & Media', sector: 'Telecommunication', industry: 'Telecom Services & Media' },
  'Real Estate': { macroSector: 'Consumer Discretionary', sector: 'Realty', industry: 'Real Estate Development' },
};

/**
 * Normalizes NSE, BSE, Yahoo Finance, and NorthMan constituent descriptions
 * into the consistent 4-level NorthMan hierarchy:
 * Macro Sector -> Sector -> Industry -> Basic Industry.
 */
export function mapToNorthManIndustryHierarchy(params: {
  companyName: string;
  yahooSector?: string | null;
  yahooIndustry?: string | null;
  northmanSector?: string | null;
  northmanIndexId?: IndexId;
}): IndustryClassification {
  // 1. Preserve NorthMan index taxonomy alignment cleanly first
  if (params.northmanIndexId === 'defense') {
    const basic = params.northmanSector || 'Aerospace & Defence Systems';
    return {
      macroSector: 'Industrials',
      sector: 'Capital Goods',
      industry: 'Aerospace & Defense',
      basicIndustry: basic,
      slug: slugifyIndustry('Aerospace & Defense'),
    };
  }
  if (params.northmanIndexId === 'bank') {
    const isNbfc = /nbfc|finance/i.test(params.northmanSector ?? '');
    const industry = isNbfc ? 'Financial Institutions & NBFCs' : 'Banking';
    return {
      macroSector: 'Financial Services',
      sector: 'Financial Services',
      industry,
      basicIndustry: params.northmanSector || (isNbfc ? 'Non-Banking Financial Companies' : 'Scheduled Commercial Banks'),
      slug: slugifyIndustry(industry),
    };
  }
  if (params.northmanIndexId === 'it') {
    return {
      macroSector: 'Information Technology',
      sector: 'Information Technology',
      industry: 'IT Services & Software',
      basicIndustry: params.northmanSector || 'IT Services & Consulting',
      slug: slugifyIndustry('IT Services & Software'),
    };
  }

  // 2. Match explicit Yahoo industry/sector or company corporate keywords
  const searchCorpus = [
    params.yahooIndustry ?? '',
    params.yahooSector ?? '',
    params.northmanSector ?? '',
    params.companyName,
  ]
    .filter(Boolean)
    .join(' | ');

  for (const rule of YAHOO_AND_KEYWORD_RULES) {
    if (rule.pattern.test(searchCorpus)) {
      return {
        macroSector: rule.macroSector,
        sector: rule.sector,
        industry: rule.industry,
        basicIndustry: params.yahooIndustry || rule.basicIndustry,
        slug: slugifyIndustry(rule.industry),
      };
    }
  }

  if (params.yahooSector && YAHOO_SECTOR_FALLBACK[params.yahooSector]) {
    const fb = YAHOO_SECTOR_FALLBACK[params.yahooSector];
    return {
      macroSector: fb.macroSector,
      sector: fb.sector,
      industry: fb.industry,
      basicIndustry: params.yahooIndustry || fb.industry,
      slug: slugifyIndustry(fb.industry),
    };
  }

  // 3. Honest unclassified bucket if neither exchange classification nor Yahoo profile has populated yet
  return {
    macroSector: 'Diversified Equities',
    sector: 'Broad Listed Equities',
    industry: 'Unclassified / Pending Industry Sync',
    basicIndustry: 'Listed Ordinary Equity',
    slug: 'unclassified-pending-industry-sync',
  };
}

export function getSectorBenchmarkSymbol(industry: string): { symbol: string; name: string } {
  if (/bank/i.test(industry)) return { symbol: '^NSEBANK', name: 'NIFTY BANK' };
  if (/it|software|technology|electronics/i.test(industry)) return { symbol: '^CNXIT', name: 'NIFTY IT' };
  if (/pharma|healthcare/i.test(industry)) return { symbol: '^CNXPHARMA', name: 'NIFTY PHARMA' };
  if (/auto/i.test(industry)) return { symbol: '^CNXAUTO', name: 'NIFTY AUTO' };
  if (/oil|energy|power|utilities/i.test(industry)) return { symbol: '^CNXENERGY', name: 'NIFTY ENERGY' };
  if (/metal|mining/i.test(industry)) return { symbol: '^CNXMETAL', name: 'NIFTY METAL' };
  if (/fmcg|staples|food/i.test(industry)) return { symbol: '^CNXFMCG', name: 'NIFTY FMCG' };
  if (/infra|construction|engineering|defense|defence/i.test(industry)) return { symbol: '^CNXINFRA', name: 'NIFTY INFRA' };
  if (/real estate|realty/i.test(industry)) return { symbol: '^CNXREALTY', name: 'NIFTY REALTY' };
  return { symbol: '^NSEI', name: 'NIFTY 50' };
}
