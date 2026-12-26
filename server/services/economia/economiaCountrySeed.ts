import type { EconomiaEntityType } from '../../../src/types/economia.ts';

/**
 * ISO-3166-1 alpha-2 -> numeric string (3-digit zero-padded) for accurate Natural Earth 110m map matching.
 * This is purely a standard geographic code crosswalk (ISO 3166-1), not economic data.
 */
export const ISO2_TO_NUMERIC: Record<string, string> = {
  AF: '004', AL: '008', DZ: '012', AS: '016', AD: '020', AO: '024', AI: '660', AQ: '010',
  AG: '028', AR: '032', AM: '051', AW: '533', AU: '036', AT: '040', AZ: '031', BS: '044',
  BH: '048', BD: '050', BB: '052', BY: '112', BE: '056', BZ: '084', BJ: '204', BM: '060',
  BT: '064', BO: '068', BA: '070', BW: '072', BR: '076', BN: '096', BG: '100', BF: '854',
  BI: '108', CV: '132', KH: '116', CM: '120', CA: '124', KY: '136', CF: '140', TD: '148',
  CL: '152', CN: '156', CO: '170', KM: '174', CG: '178', CD: '180', CR: '188', CI: '384',
  HR: '191', CU: '192', CW: '531', CY: '196', CZ: '203', DK: '208', DJ: '262', DM: '212',
  DO: '214', EC: '218', EG: '818', SV: '222', GQ: '226', ER: '232', EE: '233', SZ: '748',
  ET: '231', FJ: '242', FI: '246', FR: '250', GA: '266', GM: '270', GE: '268', DE: '276',
  GH: '288', GR: '300', GL: '304', GD: '308', GU: '316', GT: '320', GN: '324', GW: '624',
  GY: '328', HT: '332', HN: '340', HK: '344', HU: '348', IS: '352', IN: '356', ID: '360',
  IR: '364', IQ: '368', IE: '372', IM: '833', IL: '376', IT: '380', JM: '388', JP: '392',
  JO: '400', KZ: '398', KE: '404', KI: '296', KP: '408', KR: '410', KW: '414', KG: '417',
  LA: '418', LV: '428', LB: '422', LS: '426', LR: '430', LY: '434', LI: '438', LT: '440',
  LU: '442', MO: '446', MG: '450', MW: '454', MY: '458', MV: '462', ML: '466', MT: '470',
  MH: '584', MR: '478', MU: '480', MX: '484', FM: '583', MD: '498', MC: '492', MN: '496',
  ME: '499', MA: '504', MZ: '508', MM: '104', NA: '516', NR: '520', NP: '524', NL: '528',
  NC: '540', NZ: '554', NI: '558', NE: '562', NG: '566', MK: '807', NO: '578', OM: '512',
  PK: '586', PW: '585', PS: '275', PA: '591', PG: '598', PY: '600', PE: '604', PH: '608',
  PL: '616', PT: '620', PR: '630', QA: '634', RO: '642', RU: '643', RW: '646', KN: '659',
  LC: '662', VC: '670', WS: '882', SM: '674', ST: '678', SA: '682', SN: '686', RS: '688',
  SC: '690', SL: '694', SG: '702', SX: '534', SK: '703', SI: '705', SB: '090', SO: '706',
  ZA: '710', SS: '728', ES: '724', LK: '144', SD: '729', SR: '740', SE: '752', CH: '756',
  SY: '760', TW: '158', TJ: '762', TZ: '834', TH: '764', TL: '626', TG: '768', TO: '776',
  TT: '780', TN: '788', TR: '792', TM: '795', TC: '796', TV: '798', UG: '800', UA: '804',
  AE: '784', GB: '826', US: '840', UY: '858', UZ: '860', VU: '548', VE: '862', VN: '704',
  VG: '092', VI: '850', YE: '887', ZM: '894', ZW: '716',
};

/**
 * Standard ISO-4217 currency reference per ISO2 (fallback null if unknown — never invented).
 */
export const ISO2_TO_CURRENCY: Record<string, { code: string; name: string }> = {
  AU: { code: 'AUD', name: 'Australian Dollar' },
  IN: { code: 'INR', name: 'Indian Rupee' },
  US: { code: 'USD', name: 'US Dollar' },
  GB: { code: 'GBP', name: 'British Pound' },
  ZA: { code: 'ZAR', name: 'South African Rand' },
  DE: { code: 'EUR', name: 'Euro' },
  FR: { code: 'EUR', name: 'Euro' },
  IT: { code: 'EUR', name: 'Euro' },
  ES: { code: 'EUR', name: 'Euro' },
  NL: { code: 'EUR', name: 'Euro' },
  BE: { code: 'EUR', name: 'Euro' },
  AT: { code: 'EUR', name: 'Euro' },
  IE: { code: 'EUR', name: 'Euro' },
  FI: { code: 'EUR', name: 'Euro' },
  PT: { code: 'EUR', name: 'Euro' },
  GR: { code: 'EUR', name: 'Euro' },
  JP: { code: 'JPY', name: 'Japanese Yen' },
  CN: { code: 'CNY', name: 'Chinese Yuan' },
  BR: { code: 'BRL', name: 'Brazilian Real' },
  NG: { code: 'NGN', name: 'Nigerian Naira' },
  CA: { code: 'CAD', name: 'Canadian Dollar' },
  CH: { code: 'CHF', name: 'Swiss Franc' },
  KR: { code: 'KRW', name: 'South Korean Won' },
  MX: { code: 'MXN', name: 'Mexican Peso' },
  ID: { code: 'IDR', name: 'Indonesian Rupiah' },
  SA: { code: 'SAR', name: 'Saudi Riyal' },
  AE: { code: 'AED', name: 'UAE Dirham' },
  SG: { code: 'SGD', name: 'Singapore Dollar' },
  HK: { code: 'HKD', name: 'Hong Kong Dollar' },
  NZ: { code: 'NZD', name: 'New Zealand Dollar' },
  SE: { code: 'SEK', name: 'Swedish Krona' },
  NO: { code: 'NOK', name: 'Norwegian Krone' },
  DK: { code: 'DKK', name: 'Danish Krone' },
  PL: { code: 'PLN', name: 'Polish Zloty' },
  TR: { code: 'TRY', name: 'Turkish Lira' },
  RU: { code: 'RUB', name: 'Russian Ruble' },
  AR: { code: 'ARS', name: 'Argentine Peso' },
  CL: { code: 'CLP', name: 'Chilean Peso' },
  CO: { code: 'COP', name: 'Colombian Peso' },
  EG: { code: 'EGP', name: 'Egyptian Pound' },
  KE: { code: 'KES', name: 'Kenyan Shilling' },
  PK: { code: 'PKR', name: 'Pakistani Rupee' },
  BD: { code: 'BDT', name: 'Bangladeshi Taka' },
  VN: { code: 'VND', name: 'Vietnamese Dong' },
  TH: { code: 'THB', name: 'Thai Baht' },
  MY: { code: 'MYR', name: 'Malaysian Ringgit' },
  PH: { code: 'PHP', name: 'Philippine Peso' },
  IL: { code: 'ILS', name: 'Israeli Shekel' },
  QA: { code: 'QAR', name: 'Qatari Riyal' },
  KW: { code: 'KWD', name: 'Kuwaiti Dinar' },
  LK: { code: 'LKR', name: 'Sri Lankan Rupee' },
  NP: { code: 'NPR', name: 'Nepalese Rupee' },
  TW: { code: 'TWD', name: 'New Taiwan Dollar' },
  UA: { code: 'UAH', name: 'Ukrainian Hryvnia' },
  CZ: { code: 'CZK', name: 'Czech Koruna' },
  HU: { code: 'HUF', name: 'Hungarian Forint' },
  RO: { code: 'RON', name: 'Romanian Leu' },
  PE: { code: 'PEN', name: 'Peruvian Sol' },
  MA: { code: 'MAD', name: 'Moroccan Dirham' },
  GH: { code: 'GHS', name: 'Ghanaian Cedi' },
  ET: { code: 'ETB', name: 'Ethiopian Birr' },
};

const TERRITORY_ISO2 = new Set([
  'ABW', 'ASM', 'BMU', 'CYM', 'CHI', 'CUW', 'FRO', 'GIB', 'GRL', 'GUM', 'HKG', 'IMN',
  'MAC', 'MAF', 'MNP', 'NCL', 'PRI', 'PYF', 'SXM', 'TCA', 'VGB', 'VIR', 'PSE', 'XKX',
]);

export function iso2ToFlagEmoji(iso2: string | null | undefined): string | null {
  if (!iso2 || !/^[A-Z]{2}$/.test(iso2.toUpperCase())) return null;
  const upper = iso2.toUpperCase();
  const base = 127397;
  return String.fromCodePoint(base + upper.charCodeAt(0), base + upper.charCodeAt(1));
}

export function slugifyEntityName(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export function classifyWorldBankEntityType(
  wbId: string,
  regionId: string | undefined,
  regionValue: string | undefined,
  name: string
): EconomiaEntityType {
  if (wbId === 'WLD') return 'world_aggregate';
  const rId = (regionId ?? '').toUpperCase();
  const rVal = (regionValue ?? '').toLowerCase();
  if (rId === 'NA' || rVal === 'aggregates') {
    if (/(income|oecd|euro area|european union|ida|ibrd|heavily indebted|least developed|small states|demographic|fragile)/i.test(name)) {
      return 'economic_group';
    }
    return 'regional_aggregate';
  }
  if (TERRITORY_ISO2.has(wbId.toUpperCase())) {
    return 'territory';
  }
  return 'country';
}

export function isSovereignOrTerritoryType(t: EconomiaEntityType): boolean {
  return t === 'country' || t === 'territory' || t === 'other_area';
}

/**
 * Common alternate search names for countries (helps natural queries like "UK", "US", "USA", "UAE", "Korea").
 */
export const COUNTRY_ALIASES: Record<string, string[]> = {
  USA: ['US', 'U.S.', 'United States of America', 'America'],
  GBR: ['UK', 'U.K.', 'Britain', 'Great Britain', 'England'],
  ARE: ['UAE', 'Emirates'],
  KOR: ['South Korea', 'Republic of Korea'],
  PRK: ['North Korea'],
  RUS: ['Russia'],
  TUR: ['Turkey', 'Turkiye'],
  IRN: ['Iran'],
  EGY: ['Egypt'],
  VNM: ['Vietnam'],
  VEN: ['Venezuela'],
  SYR: ['Syria'],
  YEM: ['Yemen'],
  LAO: ['Laos'],
  SVK: ['Slovakia'],
  CZE: ['Czech Republic', 'Czechia'],
  IND: ['Bharat', 'India'],
  AUS: ['Oz', 'Australia'],
  ZAF: ['RSA', 'South Africa'],
  DEU: ['Deutschland', 'Germany'],
  JPN: ['Nippon', 'Japan'],
  CHN: ['PRC', 'China'],
};
