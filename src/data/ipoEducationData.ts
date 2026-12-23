export interface IpoGlossaryItem {
  id: string;
  term: string;
  shortAliases?: string[];
  category: 'Basics' | 'Issue Structure' | 'Bidding & Allotment' | 'Financials & Valuation';
  summary: string;
  example: string;
  watchOut: string;
}

export const IPO_GLOSSARY: IpoGlossaryItem[] = [
  {
    id: 'what-is-ipo',
    term: 'What is an IPO?',
    shortAliases: ['IPO', 'Initial Public Offering'],
    category: 'Basics',
    summary:
      'An Initial Public Offering (IPO) is when a private company sells shares to the public for the first time and lists on a stock exchange such as NSE or BSE.',
    example:
      'A company needing growth capital may issue new shares to public investors, after which those shares trade daily on the exchange.',
    watchOut: 'Being listed does not guarantee profits; always review the business, financials, and disclosed risks in the offer document.',
  },
  {
    id: 'mainboard-vs-sme',
    term: 'Mainboard vs SME IPO',
    shortAliases: ['Mainboard', 'SME'],
    category: 'Basics',
    summary:
      'Mainboard IPOs are larger companies listing on the main NSE/BSE boards with smaller retail lot sizes (~₹14,000–₹15,000). SME IPOs are smaller companies listing on dedicated SME platforms with much larger minimum lot amounts (typically ₹1 lakh+) and lower trading liquidity.',
    example:
      'A Mainboard lot might be 7 shares at ₹1,960 (₹13,720), whereas an SME lot often requires 1,000+ shares.',
    watchOut: 'SME stocks can experience wider bid-ask spreads and sharper price swings because fewer shares trade each day.',
  },
  {
    id: 'fresh-vs-ofs',
    term: 'Fresh Issue vs OFS',
    shortAliases: ['Fresh Issue', 'OFS', 'Offer for Sale'],
    category: 'Issue Structure',
    summary:
      'In a Fresh Issue, new shares are created and the money goes to the company for debt repayment, factories, or growth. In an Offer for Sale (OFS), existing promoters or investors sell their shares and keep the proceeds — the company gets ₹0 from the OFS portion.',
    example:
      'If a ₹6,560 Cr IPO has ₹3,560 Cr Fresh Issue and ₹3,000 Cr OFS, only ₹3,560 Cr (less issue expenses) enters the company balance sheet.',
    watchOut: 'A 100% OFS is not automatically bad (e.g., an established profitable subsidiary listing), but check why early shareholders are exiting.',
  },
  {
    id: 'price-band',
    term: 'Price Band',
    category: 'Issue Structure',
    summary:
      'The minimum (floor) and maximum (cap) price per share within which investors can place bids during a book-built IPO.',
    example: 'A price band of ₹66 to ₹70 means valid bids can be submitted only within that range.',
    watchOut: 'The price band is set by the issuer and lead managers based on demand feedback — it is not a regulatory certification of fair value.',
  },
  {
    id: 'lot-size',
    term: 'Lot Size',
    category: 'Issue Structure',
    summary: 'The minimum fixed number of shares you must apply for in an IPO, and multiples thereof.',
    example: 'If lot size is 214 shares and cap price is ₹70, one retail lot costs 214 × ₹70 = ₹14,980.',
    watchOut: 'Retail category applications are capped at ₹2,00,000 total bid value.',
  },
  {
    id: 'cut-off-price',
    term: 'Cut-off Price',
    category: 'Bidding & Allotment',
    summary:
      'A bidding option available to Retail Individual Investors (and eligible employees) signaling willingness to pay whichever final price is discovered within the price band.',
    example: 'In a ₹1,865–₹1,960 band, selecting cut-off ensures your bid remains valid if the final price is fixed at ₹1,960.',
    watchOut: 'If you bid below the final discovered price, your application is excluded from allotment.',
  },
  {
    id: 'book-building',
    term: 'Book Building',
    category: 'Issue Structure',
    summary:
      'The process where institutional, non-institutional, and retail investors bid across a price band over 3+ trading days so the final issue price reflects demand.',
    example: 'Unlike fixed-price issues, book-built issues announce a price band and determine the final offer price after bidding closes.',
    watchOut: 'High bidding volume can reflect short-term momentum rather than long-term business value.',
  },
  {
    id: 'investor-categories',
    term: 'QIB, NII and Retail Categories',
    shortAliases: ['QIB', 'NII', 'HNI', 'RII', 'Retail'],
    category: 'Bidding & Allotment',
    summary:
      'IPO shares are reserved across investor buckets: Qualified Institutional Buyers (QIBs: mutual funds, insurers, banks, FPIs), Non-Institutional Investors (NIIs/HNIs: applications above ₹2 lakh), and Retail Individual Investors (RIIs: applications up to ₹2 lakh).',
    example: 'In a standard profitable Mainboard book-built IPO, allocation is typically up to 50% QIB, at least 15% NII, and at least 35% Retail.',
    watchOut: 'Loss-making companies issuing under Regulation 6(2) follow stricter institutional rules (typically 75% QIB / 15% NII / 10% Retail).',
  },
  {
    id: 'anchor-investors',
    term: 'Anchor Investors',
    category: 'Bidding & Allotment',
    summary:
      'Large institutional investors (typically mutual funds, sovereign funds, insurers) allotted shares one working day before the public IPO opens, subject to lock-in periods.',
    example: 'In India, half of anchor shares are locked in for 30 days and the remaining half for 90 days after allotment.',
    watchOut: 'Anchor participation shows institutional interest at the offer price, but anchor funds can still lose money or sell once lock-ins end.',
  },
  {
    id: 'oversubscription',
    term: 'Oversubscription',
    shortAliases: ['Subscription', '5x'],
    category: 'Bidding & Allotment',
    summary:
      'When total bids received exceed the shares available in a category. For example, 5x subscription means bids were placed for roughly five times the shares offered in that category.',
    example: 'If 1 Cr shares are reserved for Retail and bids arrive for 5 Cr shares, Retail is subscribed 5.00x.',
    watchOut: '5x subscription reduces the chance of allotment in the retail lottery — it does NOT mean investors will earn 5x returns.',
  },
  {
    id: 'allotment',
    term: 'Allotment',
    category: 'Bidding & Allotment',
    summary:
      'The formal process by the registrar of deciding which applicants receive shares after bidding closes, followed by demat credit for winners and mandate unblocking for non-allottees.',
    example: 'When Retail is oversubscribed, valid 1-lot applications enter a computerized lottery so each winner typically receives one lot.',
    watchOut: 'Only verify allotment on official registrar portals (KFin, MUFG Intime, Bigshare, Cameo) or NSE/BSE — never share PAN on unofficial sites.',
  },
  {
    id: 'listing-price',
    term: 'Listing Price',
    category: 'Bidding & Allotment',
    summary:
      'The first traded price on the stock exchange at market open on listing day, discovered via the pre-open auction.',
    example: 'Listing gain at open = ((Listing open price / Issue price) - 1) × 100. An issue at ₹100 opening at ₹90 has a -10% listing return.',
    watchOut: 'Opening prices can differ sharply from first-day closing prices — and IPOs frequently list below their issue price.',
  },
  {
    id: 'pe-ratio',
    term: 'P/E Ratio',
    shortAliases: ['P/E', 'Price to Earnings'],
    category: 'Financials & Valuation',
    summary:
      'Price-to-Earnings divides the issue price by Earnings Per Share (EPS), showing how many rupees investors pay for ₹1 of annual profit.',
    example: 'At an issue price of ₹70 and EPS of ₹2.60, P/E ≈ 26.9x.',
    watchOut: 'P/E is meaningless when earnings are negative or distorted by one-time gains; always compare within the same industry and fiscal period.',
  },
  {
    id: 'pb-ratio',
    term: 'P/B Ratio',
    shortAliases: ['P/B', 'Price to Book'],
    category: 'Financials & Valuation',
    summary:
      'Price-to-Book compares the issue price to Net Asset Value (book value) per share. Especially useful for banks, NBFCs, and housing finance companies whose balance sheets consist mostly of financial assets.',
    example: 'If issue price is ₹70 and post-issue book value is ₹20/share, P/B is 3.5x.',
    watchOut: 'Asset-light software or consumer brands often trade at higher P/B than industrial or lending businesses.',
  },
  {
    id: 'ev-ebitda',
    term: 'EV/EBITDA',
    category: 'Financials & Valuation',
    summary:
      'Enterprise Value divided by EBITDA. Accounts for both equity value and net debt, making it useful for comparing capital-intensive companies with different debt levels.',
    example: 'EV = Post-issue Market Cap + Total Borrowings - Cash & Equivalents.',
    watchOut: 'Not suitable for banks or NBFCs where debt is the raw material of the lending business.',
  },
  {
    id: 'eps',
    term: 'EPS',
    shortAliases: ['Earnings Per Share'],
    category: 'Financials & Valuation',
    summary: 'Profit After Tax attributable to equity shareholders divided by weighted average (or post-issue) share count.',
    example: '₹1,000 Cr profit across 100 Cr shares gives ₹10 EPS.',
    watchOut: 'Check whether EPS in the RHP is pre-issue or diluted post-issue — fresh shares dilute existing EPS.',
  },
  {
    id: 'ebitda',
    term: 'EBITDA',
    category: 'Financials & Valuation',
    summary:
      'Earnings Before Interest, Taxes, Depreciation, and Amortization — an approximation of core operating cash profit before financing and non-cash charges.',
    example: 'EBITDA margin = (EBITDA / Revenue from operations) × 100.',
    watchOut: 'Always verify the calculation basis because companies can exclude one-time expenses in "adjusted" EBITDA.',
  },
  {
    id: 'roe-roce',
    term: 'ROE & ROCE',
    shortAliases: ['ROE', 'ROCE', 'RoNW'],
    category: 'Financials & Valuation',
    summary:
      'ROE (or RoNW) measures profit generated per rupee of shareholder equity. ROCE measures operating profit (EBIT) generated per rupee of total capital employed (equity + debt).',
    example: 'A company earning ₹150 Cr PAT on ₹1,000 Cr equity delivers 15% ROE.',
    watchOut: 'High debt can artificially boost ROE while lowering balance-sheet safety; check ROCE and Debt-to-Equity alongside ROE.',
  },
  {
    id: 'working-capital',
    term: 'Working Capital',
    category: 'Financials & Valuation',
    summary:
      'Money tied up in day-to-day operations — primarily inventory and unpaid customer receivables minus supplier payables.',
    example: 'Many manufacturing IPOs allocate fresh-issue funds to working capital to support larger orders.',
    watchOut: 'If working capital grows much faster than revenue, cash may be getting stuck with customers or unsold inventory.',
  },
  {
    id: 'debt-to-equity',
    term: 'Debt-to-Equity',
    shortAliases: ['D/E'],
    category: 'Financials & Valuation',
    summary: 'Total borrowings divided by shareholder equity (net worth), indicating reliance on borrowed funds versus owners’ capital.',
    example: '₹500 Cr debt on ₹1,000 Cr equity equals 0.50x Debt-to-Equity.',
    watchOut: 'Lending institutions (banks/NBFCs/HFCs) naturally operate at much higher leverage than manufacturing or IT companies.',
  },
  {
    id: 'cfo',
    term: 'Cash Flow from Operations',
    shortAliases: ['CFO', 'Operating Cash Flow'],
    category: 'Financials & Valuation',
    summary:
      'Actual cash generated (or consumed) by core business activities after working-capital changes and taxes — often a sharper reality check than accounting profit.',
    example: 'Consistent positive CFO close to or exceeding PAT suggests healthy earnings quality.',
    watchOut: 'Repeatedly positive PAT paired with negative CFO deserves closer reading of receivables, inventory, and notes to accounts.',
  },
];

export function findIpoGlossaryItem(termOrId: string): IpoGlossaryItem | undefined {
  const clean = termOrId.trim().toLowerCase();
  return IPO_GLOSSARY.find(
    (item) =>
      item.id === clean ||
      item.term.toLowerCase() === clean ||
      item.shortAliases?.some((a) => a.toLowerCase() === clean)
  );
}
