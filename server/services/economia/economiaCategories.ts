import type { EconomiaCategoryId, EconomiaCategoryMeta } from '../../../src/types/economia.ts';

export const ECONOMIA_CATEGORIES: EconomiaCategoryMeta[] = [
  {
    id: 'national-accounts',
    code: 'A',
    label: 'National Accounts & Economic Output',
    shortLabel: 'National Accounts',
    description: 'GDP, real growth, GNI, consumption, capital formation, productivity, and value added.',
  },
  {
    id: 'labour-markets',
    code: 'B',
    label: 'Employment & Labour Markets',
    shortLabel: 'Labour Markets',
    description: 'Unemployment, youth/gender/age breakdowns, participation, wages, hours, and informal employment.',
  },
  {
    id: 'inflation-prices',
    code: 'C',
    label: 'Inflation & Prices',
    shortLabel: 'Inflation & Prices',
    description: 'CPI, PPI, core/food/housing inflation, price levels, deflators, and property indices.',
  },
  {
    id: 'monetary-banking-policy',
    code: 'D',
    label: 'Monetary Economics & Central Banking',
    shortLabel: 'Monetary Policy',
    description: 'Policy rates, lending/deposit rates, money supply, central bank reserves, and credit growth.',
  },
  {
    id: 'public-finance',
    code: 'E',
    label: 'Government & Public Finance',
    shortLabel: 'Public Finance',
    description: 'Government debt, fiscal balances, tax revenue, expenditure, interest payments, and budgets.',
  },
  {
    id: 'external-trade',
    code: 'F',
    label: 'External Sector & International Trade',
    shortLabel: 'Trade & External',
    description: 'Exports, imports, trade balance, current account, FDI, remittances, reserves, and external debt.',
  },
  {
    id: 'financial-system',
    code: 'G',
    label: 'Banking & Financial System',
    shortLabel: 'Financial System',
    description: 'Deposits, private credit, NPLs, capital adequacy, market capitalization, and financial inclusion.',
  },
  {
    id: 'demographics',
    code: 'H',
    label: 'Demographics & Population',
    shortLabel: 'Demographics',
    description: 'Population, growth, density, urbanization, age/sex structure, fertility, mortality, and migration.',
  },
  {
    id: 'industry-production',
    code: 'I',
    label: 'Industry & Production',
    shortLabel: 'Industry',
    description: 'Manufacturing, agriculture, mining, construction, services, tourism, and industrial output.',
  },
  {
    id: 'infrastructure-energy',
    code: 'J',
    label: 'Infrastructure & Energy',
    shortLabel: 'Energy & Infra',
    description: 'Electricity generation, renewables, oil/gas/coal, transport networks, ports, water, and telecoms.',
  },
  {
    id: 'social-development',
    code: 'K',
    label: 'Social Development',
    shortLabel: 'Social Dev',
    description: 'Poverty, Gini inequality, education, literacy, healthcare, mortality, sanitation, and water access.',
  },
  {
    id: 'environment-resources',
    code: 'L',
    label: 'Natural Resources & Environment',
    shortLabel: 'Environment',
    description: 'CO2/GHG emissions, forests, arable land, water resources, pollution, and biodiversity.',
  },
  {
    id: 'technology-innovation',
    code: 'M',
    label: 'Technology & Innovation',
    shortLabel: 'Tech & R&D',
    description: 'R&D expenditure, patents, broadband, mobile connectivity, ICT exports, and scientific articles.',
  },
  {
    id: 'regional-subnational',
    code: 'N',
    label: 'Regional & Subnational Economics',
    shortLabel: 'Regional',
    description: 'States, provinces, metropolitan regions, and subnational economic accounts where available.',
  },
  {
    id: 'additional-statistics',
    code: 'O',
    label: 'Additional Statistical Categories',
    shortLabel: 'Other Stats',
    description: 'Legitimate multi-domain statistical series discovered beyond the primary taxonomy.',
  },
];

const CATEGORY_MAP = new Map<EconomiaCategoryId, EconomiaCategoryMeta>(
  ECONOMIA_CATEGORIES.map((c) => [c.id, c])
);

export function getEconomiaCategoryMeta(id: EconomiaCategoryId): EconomiaCategoryMeta {
  return CATEGORY_MAP.get(id) ?? CATEGORY_MAP.get('additional-statistics')!;
}

/**
 * Rule-based deterministic classifier mapping source metadata into Economia's taxonomy.
 * Never drops unknown indicators — unmatched series safely land in 'additional-statistics'.
 */
const CATEGORY_RULES: Array<{ id: EconomiaCategoryId; patterns: RegExp[] }> = [
  {
    id: 'labour-markets',
    patterns: [
      /\b(unemploy|employ(ment|ed|er)|labor force|labour force|working[- ]age|wage|earning|minimum wage|working hours|hours worked)\b/i,
      /\b(informal employment|underemployment|vacanc|labour cost|labor cost|participation rate|neet\b|self[- ]employed|contributing family)\b/i,
      /\b(youth unemployment|long[- ]term unemployment|labor productivity|labour productivity|ilostat)\b/i,
    ],
  },
  {
    id: 'inflation-prices',
    patterns: [
      /\b(inflation|consumer price|cpi\b|hicp|producer price|ppi\b|wholesale price|wpi\b|deflator|price level|house price|housing price|rent index|commodity price)\b/i,
      /\b(cost of living|core inflation|food price|energy price)\b/i,
    ],
  },
  {
    id: 'monetary-banking-policy',
    patterns: [
      /\b(interest rate|policy rate|lending rate|deposit rate|central bank|money supply|broad money|narrow money|m1\b|m2\b|m3\b|monetary|reserve requirement|real interest|official exchange rate|exchange rate)\b/i,
    ],
  },
  {
    id: 'public-finance',
    patterns: [
      /\b(government debt|public debt|gross debt|net debt|fiscal|deficit|surplus|tax revenue|taxes on|government revenue|government expenditure|general government|central government|budget|interest payment|debt service|public investment|customs.*duties|subsidies|social contributions)\b/i,
    ],
  },
  {
    id: 'external-trade',
    patterns: [
      /\b(exports?|imports?|trade balance|current account|balance of payments|foreign direct investment|fdi\b|portfolio investment|foreign.*reserves|total reserves|external debt|remittances?|merchandise trade|terms of trade|tariffs?|net trade|capital account|travel services|commercial services?)\b/i,
    ],
  },
  {
    id: 'financial-system',
    patterns: [
      /\b(bank.*deposit|bank.*credit|domestic credit|nonperforming loan|non-performing loan|npl\b|capital adequacy|liquid reserves|market capitalization|listed domestic|stock traded|account ownership|financial inclusion|atm\b|commercial bank|mortgage|household debt|private sector debt|insurance)\b/i,
    ],
  },
  {
    id: 'national-accounts',
    patterns: [
      /\b(gdp|gross domestic product|gni|gross national income|gnp|gross value added|gva)\b/i,
      /\b(household.*consumption|government.*consumption|final consumption|capital formation|gross savings|national accounts)\b/i,
      /\b(purchasing power parity|ppp\b|real gdp|nominal gdp|ngdp|gdp growth|gdp per capita)\b/i,
    ],
  },
  {
    id: 'regional-subnational',
    patterns: [
      /\b(nuts[123]|subnational|regional gdp|province|state-level|metropolitan|municipality)\b/i,
    ],
  },
  {
    id: 'demographics',
    patterns: [
      /\b(population|birth rate|death rate|fertility|migration|immigrant|emigrant|urbanization|urban population|rural population|age dependency|demographic|crude birth|crude death|sex ratio|median age|net migration|refugee)\b/i,
    ],
  },
  {
    id: 'infrastructure-energy',
    patterns: [
      /\b(access to electricity|electric|energy|renewable|fossil fuel|oil production|crude oil|natural gas|coal|power consumption|transport|rail|road|airport|air transport|container port|seaport|water.*withdrawal|fuel|kwh|pipeline|logistic)\b/i,
    ],
  },
  {
    id: 'industry-production',
    patterns: [
      /\b(manufacturing|agriculture|agricultural|crop|livestock|cereal|fishery|fishing|mining|construction|industrial production|industry.*value added|services.*value added|tourism|tourist|business density|new business|capacity util|factory|food production|arable)\b/i,
    ],
  },
  {
    id: 'technology-innovation',
    patterns: [
      /\b(research and development|r&d|patent|trademark|broadband|internet user|mobile cellular|telephone|ict\b|high-technology|scientific.*article|technical journal|digital|secure internet|software|cyber)\b/i,
    ],
  },
  {
    id: 'social-development',
    patterns: [
      /\b(poverty|gini|inequality|income share|literacy|school|enrollment|enrolment|education|pupil|teacher|mortality|life expectancy|health expenditure|hospital|physician|nurse|sanitation|drinking water|immuniz|vaccin|malnutrition|stunting|wasting|tb\b|hiv|malaria|maternal|infant|who\b|social protection|living standard|gender parity)\b/i,
    ],
  },
  {
    id: 'environment-resources',
    patterns: [
      /\b(co2|carbon|greenhouse|ghg|emission|methane|nitrous oxide|forest|deforestation|biodiversity|pm2\.5|air pollution|freshwater|water stress|land area|protected area|waste|climate|mineral|natural resource|depletion)\b/i,
    ],
  },
];

export function classifyEconomiaIndicator(
  title: string,
  description?: string | null,
  sourceTopic?: string | null,
  sourceId?: string | null
): EconomiaCategoryId {
  const cleanTitle = (title ?? '').trim();
  if (cleanTitle) {
    for (const rule of CATEGORY_RULES) {
      if (rule.patterns.some((re) => re.test(cleanTitle))) {
        return rule.id;
      }
    }
  }

  const secondary = [sourceTopic ?? '', description ?? '', sourceId ?? '']
    .join(' ')
    .slice(0, 600);

  for (const rule of CATEGORY_RULES) {
    if (rule.patterns.some((re) => re.test(secondary))) {
      return rule.id;
    }
  }

  return 'additional-statistics';
}

/**
 * Curated synonym expansion for indicator search (never invents records; only expands search tokens).
 */
export const SEARCH_SYNONYMS: Record<string, string[]> = {
  'gdp per person': ['gdp per capita'],
  'income per person': ['gni per capita', 'gdp per capita'],
  jobless: ['unemployment', 'unemployed'],
  joblessness: ['unemployment'],
  jobs: ['employment', 'labour'],
  workforce: ['labor force', 'labour force'],
  salaries: ['wage', 'earnings'],
  pay: ['wage', 'earnings'],
  cpi: ['consumer price', 'inflation'],
  ppi: ['producer price'],
  prices: ['inflation', 'price index', 'cpi'],
  debt: ['debt', 'public debt', 'government debt', 'external debt'],
  'public debt': ['central government debt', 'general government gross debt', 'government debt'],
  'national debt': ['general government gross debt', 'central government debt'],
  deficit: ['net lending', 'fiscal', 'deficit', 'balance'],
  power: ['electricity', 'energy'],
  co2: ['carbon', 'co2', 'greenhouse'],
  carbon: ['co2', 'greenhouse', 'emission'],
  people: ['population'],
  aging: ['age dependency', 'aged 65'],
  kids: ['under-5', 'children', 'youth'],
  youth: ['15-24', 'youth'],
  women: ['female'],
  men: ['male'],
  gender: ['female', 'male', 'sex'],
  sex: ['female', 'male', 'sex'],
  fx: ['exchange rate', 'reserves'],
  forex: ['reserves', 'exchange rate'],
  reserves: ['total reserves', 'foreign exchange'],
  fdi: ['foreign direct investment'],
  exports: ['export', 'exports of goods'],
  imports: ['import', 'imports of goods'],
  housing: ['house price', 'dwelling', 'housing'],
  homes: ['house price', 'housing'],
  r_and_d: ['research and development', 'r&d'],
  'r&d': ['research and development'],
  health: ['health', 'mortality', 'life expectancy', 'physician'],
  education: ['school', 'literacy', 'enrollment'],
  farming: ['agriculture', 'agricultural', 'crop'],
  agri: ['agriculture', 'agricultural'],
  factories: ['manufacturing', 'industrial'],
  interest: ['interest rate', 'lending rate', 'policy rate'],
};

const STOP_WORDS = new Set([
  'the', 'of', 'in', 'for', 'and', 'or', 'to', 'by', 'a', 'an', 'with', 'on', 'at', 'from',
  'over', 'last', 'years', 'year', 'monthly', 'annual', 'quarterly', 'daily', 'data', 'rate',
  'show', 'me', 'what', 'is', 'vs', 'versus',
]);

export function expandSearchQuery(rawQuery: string): {
  normalized: string;
  coreTerms: string[];
  expandedTerms: string[];
} {
  const normalized = rawQuery.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!normalized) {
    return { normalized: '', coreTerms: [], expandedTerms: [] };
  }

  const expandedSet = new Set<string>();
  for (const [phrase, targets] of Object.entries(SEARCH_SYNONYMS)) {
    if (normalized.includes(phrase)) {
      for (const t of targets) expandedSet.add(t);
    }
  }

  const rawTokens = normalized
    .split(/[^a-z0-9&%.-]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));

  for (const tok of rawTokens) {
    const syns = SEARCH_SYNONYMS[tok];
    if (syns) {
      for (const s of syns) expandedSet.add(s);
    }
  }

  return {
    normalized,
    coreTerms: rawTokens,
    expandedTerms: [...expandedSet].filter((t) => !rawTokens.includes(t)),
  };
}

/**
 * Generates clean human-readable period sort key for comparisons & chronological charts.
 * Supports YYYY, YYYY-MM, YYYY-QN, YYYY-MM-DD.
 */
export function computePeriodSortKey(period: string): number {
  const clean = period.trim().toUpperCase();
  const isoDay = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoDay) {
    return Number(isoDay[1]) * 10000 + Number(isoDay[2]) * 100 + Number(isoDay[3]);
  }
  const ym = clean.match(/^(\d{4})[-M](\d{2})$/);
  if (ym) {
    return Number(ym[1]) * 10000 + Number(ym[2]) * 100 + 1;
  }
  const q = clean.match(/^(\d{4})[- ]?Q([1-4])$/);
  if (q) {
    return Number(q[1]) * 10000 + Number(q[2]) * 300;
  }
  const yr = clean.match(/^(\d{4})$/);
  if (yr) {
    return Number(yr[1]) * 10000 + 1231;
  }
  const digits = clean.replace(/\D/g, '').slice(0, 8);
  return digits ? Number(digits.padEnd(8, '0')) : 0;
}
