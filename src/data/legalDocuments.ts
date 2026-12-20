import type { LegalSectionItem } from '../components/legal/LegalDocumentLayout';

export const LEGAL_EFFECTIVE_DATE = '20 December 2026';

export const LEGAL_DOC_NAV_LINKS: Array<{
  label: string;
  to: string;
  category: string;
  summary: string;
}> = [
  {
    label: 'Legal Center',
    to: '/legal',
    category: 'Overview',
    summary: 'Directory of terms, privacy disclosures, risk notices, and data governance policies.',
  },
  {
    label: 'Terms of Use',
    to: '/terms',
    category: 'Platform Governance',
    summary: 'Conditions governing informational use, accounts, Paper Trading simulation, and intellectual property.',
  },
  {
    label: 'Privacy Policy',
    to: '/privacy',
    category: 'Data Protection',
    summary: 'How guest research sessions, Google Sign-In records, AI prompts, and preferences are processed.',
  },
  {
    label: 'Risk Disclosure',
    to: '/risk-disclosure',
    category: 'Financial Notice',
    summary: 'Market volatility, data latency boundaries, non-advisory classification, and simulation warnings.',
  },
  {
    label: 'AI Disclosure',
    to: '/legal/ai-disclosure',
    category: 'Automated Systems',
    summary: 'Third-party foundation models, guest limits, deterministic Data Assist mode, and accuracy limits.',
  },
  {
    label: 'Cookies & Storage',
    to: '/legal/cookies',
    category: 'Browser Storage',
    summary: 'Inventory of zero NorthMan tracking cookies, localStorage keys, Firebase auth storage, and PWA caches.',
  },
  {
    label: 'Market Data Notice',
    to: '/legal/market-data',
    category: 'Third-Party Data',
    summary: 'Exchange feeds, AMFI, RBI, US Treasury, SEC EDGAR, freshness statuses, and ownership boundaries.',
  },
  {
    label: 'Privacy Rights & Grievance',
    to: '/legal/privacy-rights',
    category: 'User Rights',
    summary: 'Self-serve deletion and export options alongside formal inquiry and grievance contact instructions.',
  },
];

export const TERMS_OF_USE_SECTIONS: LegalSectionItem[] = [
  {
    id: 'acceptance',
    number: '1',
    title: 'Acceptance of Terms & Platform Operator',
    paragraphs: [
      'These Terms of Use govern your access to and use of NorthMan Analytics (the “Platform”), including its web application, research workspaces, analytical calculators, NorthMan AI interface, Learning Academy, and simulated Paper Trading workspace.',
      'NorthMan Analytics is operated as a registered Micro Enterprise (MSME) in India under Udyam Registration No. UDYAM-MH-17-0267029 (Services; NIC 63121, 63122), operating from Nalasopara West, Palghar, Maharashtra, India — PIN 401203. By accessing or using the Platform, you agree to be bound by these Terms.',
    ],
  },
  {
    id: 'eligibility',
    number: '2',
    title: 'Eligibility & Public Guest Access',
    paragraphs: [
      'Core research features, market overview workspaces, educational content, and NorthMan AI are made accessible to public visitors without mandatory registration. If you choose to create or use an authenticated workspace (such as Paper Trading via Google Sign-In), you represent that you are legally competent to enter into a binding agreement under the Indian Contract Act, 1872.',
      'If you access the Platform on behalf of an organization, you confirm that you have authority to bind that organization to these Terms.',
    ],
  },
  {
    id: 'informational-scope',
    number: '3',
    title: 'Informational & Educational Scope Only',
    paragraphs: [
      'NorthMan Analytics provides structured financial information, quantitative calculations, multi-asset research utilities, RiskRay framework diagnostics, Shark Lens public-disclosure summaries, educational materials, and AI-assisted research summaries solely for general informational and educational purposes.',
      'NorthMan Analytics is not registered with the Securities and Exchange Board of India (SEBI) as an Investment Adviser, Research Analyst, Stock Broker, or Portfolio Manager. Nothing on the Platform constitutes personalized investment advice, legal or tax counsel, or a solicitation or recommendation to buy, sell, or hold any security, fund, or derivative.',
    ],
  },
  {
    id: 'accounts-security',
    number: '4',
    title: 'Accounts, Google Sign-In & Security',
    paragraphs: [
      'Optional authentication uses Google Sign-In powered by Firebase Authentication. You are responsible for maintaining the security of your Google account and notifying us promptly if you suspect unauthorized access to any workspace associated with your sign-in.',
      'NorthMan Analytics reserves the right to restrict or suspend access to authenticated or guest features where automated abuse, credential compromise, or violations of these Terms are detected.',
    ],
  },
  {
    id: 'paper-trading',
    number: '5',
    title: 'Simulated Paper Trading Environment',
    paragraphs: [
      'NorthMan Paper Trading operates exclusively with virtual, non-monetary balances for educational simulation and strategy journaling. No real-money deposits, withdrawals, brokerage routing, or live order executions occur on the Platform.',
      'Simulated fills, slippage estimates, margin checks, and realized/unrealized profit-and-loss figures are approximations and may differ materially from actual market execution, liquidity, brokerage charges, taxes, and regulatory fees.',
    ],
  },
  {
    id: 'ai-features',
    number: '6',
    title: 'AI-Assisted Research & Usage Limits',
    paragraphs: [
      'NorthMan AI combines backend retrieval tools with third-party generative AI models (and a deterministic Data Assist fallback when generative services are unavailable). AI outputs may contain omissions, outdated references, or reasoning errors and must always be verified independently against primary filings and exchange disclosures.',
      'To maintain sustainable zero-cost public access, anonymous and authenticated AI queries are subject to server-side rate limits, daily usage allowances, prompt length caps, and temporary caching. Automated scraping or deliberate circumvention of usage controls is prohibited.',
    ],
  },
  {
    id: 'prohibited-use',
    number: '7',
    title: 'Acceptable & Prohibited Conduct',
    bullets: [
      'Do not use automated bots, scrapers, or bulk harvesting tools against NorthMan APIs or pages in a manner that degrades availability for other visitors.',
      'Do not attempt to bypass authentication boundaries, rate limits, cross-origin policies, or per-user workspace isolation.',
      'Do not redistribute proprietary layouts, RiskRay structures, or third-party market feeds as a competing commercial feed without written permission.',
      'Do not upload malicious code, unlawful content, or sensitive personal/financial credentials (such as brokerage passwords, PAN, Aadhaar, or bank account numbers) into AI prompts or notes.',
    ],
  },
  {
    id: 'ip',
    number: '8',
    title: 'Intellectual Property',
    paragraphs: [
      'All original NorthMan Analytics branding, interface design, software code, documentation, editorial copy, visual layouts, RiskRay factor taxonomy, and proprietary calculation workflows remain the property of NorthMan Analytics and its licensors.',
      'Third-party company names, ticker symbols, exchange trademarks, AMFI scheme names, and public news excerpts belong to their respective owners and are referenced strictly for informational identification.',
    ],
  },
  {
    id: 'third-party-data',
    number: '9',
    title: 'Third-Party Data, Links & Availability',
    paragraphs: [
      'The Platform integrates publicly available and licensed third-party data feeds, RSS news sources, and external reference links. NorthMan Analytics does not control external websites or guarantee uninterrupted availability, real-time precision, or completeness of any third-party feed.',
      'We may modify, pause, or retire features, models, or data integrations at any time to preserve platform stability, legal compliance, or operating sustainability.',
    ],
  },
  {
    id: 'liability',
    number: '10',
    title: 'Disclaimers & Limitation of Liability',
    paragraphs: [
      'To the maximum extent permitted by applicable Indian law, the Platform is provided on an “as is” and “as available” basis without warranties of merchantability, fitness for a particular purpose, accuracy, or uninterrupted operation.',
      'NorthMan Analytics shall not be liable for any trading losses, investment decisions, indirect or consequential damages, data loss, or service interruptions arising from your reliance on market figures, calculations, simulated Paper Trading results, or AI-generated content.',
    ],
  },
  {
    id: 'changes-termination',
    number: '11',
    title: 'Changes to Terms & Termination',
    paragraphs: [
      'We may update these Terms periodically to reflect new features, infrastructure updates, or legal requirements. Revised versions become effective on the stated Effective Date published at the top of this document.',
      'We may suspend or terminate access to the Platform for conduct that breaches these Terms, threatens security, or violates applicable law.',
    ],
  },
  {
    id: 'governing-law',
    number: '12',
    title: 'Governing Law, Jurisdiction & Contact',
    paragraphs: [
      'These Terms are governed by and construed in accordance with the laws of India. Subject to applicable consumer or statutory provisions, courts having jurisdiction over Palghar, Maharashtra, India shall have jurisdiction over disputes arising out of or relating to the Platform.',
      'Questions or notices regarding these Terms may be directed to northmananalytics@gmail.com.',
    ],
  },
];

export const PRIVACY_POLICY_SECTIONS: LegalSectionItem[] = [
  {
    id: 'overview',
    number: '1',
    title: 'Scope & Operator Identity',
    paragraphs: [
      'This Privacy Policy explains how NorthMan Analytics (Udyam Reg: UDYAM-MH-17-0267029, operating from Nalasopara West, Palghar, Maharashtra, India — PIN 401203) collects, uses, stores, and protects information when you visit the Platform.',
      'We follow data minimization principles: public financial research requires no registration, and we do not operate third-party advertising networks or sell personal information.',
    ],
  },
  {
    id: 'categories-collected',
    number: '2',
    title: 'Categories of Information Processed',
    table: {
      headers: ['Context', 'Data Processed', 'Purpose'],
      rows: [
        [
          'Guest Research & Browsing',
          'Standard HTTP request metadata (IP address, user agent, route path), local theme/watchlist/portfolio preferences stored in browser localStorage.',
          'Deliver pages, protect backend APIs from abuse, remember display preferences locally.',
        ],
        [
          'NorthMan AI (Guest or Signed-In)',
          'User-submitted prompts, optional page context (e.g., ticker viewed), optional research portfolio holdings attached by the user, random guest session identifier (`northman_ai_guest_session_v1`), HMAC-hashed caller/IP rate-limit tokens.',
          'Generate analytical responses, preserve conversation history for the caller, apply free-tier usage quotas, and cache non-private repeated queries.',
        ],
        [
          'Optional Google Sign-In & Paper Trading',
          'Google/Firebase Auth UID, email address, display name, profile photo URL, virtual Paper Trading orders, holdings, positions, journal entries, and preferences.',
          'Authenticate your session and isolate your personal simulator and preference workspace.',
        ],
        [
          'Direct Email Support',
          'Email address and message contents sent voluntarily to northmananalytics@gmail.com.',
          'Respond to inquiries, corrections, support requests, and privacy/grievance notices.',
        ],
      ],
    },
  },
  {
    id: 'legal-basis',
    number: '3',
    title: 'Legal Framework & Consent Basis',
    paragraphs: [
      'NorthMan Analytics processes digital personal data in alignment with the Information Technology Act, 2000, the Information Technology (Reasonable Security Practices and Procedures and Sensitive Personal Data or Information) Rules, 2011, and the Digital Personal Data Protection Act, 2023 (“DPDP Act”).',
      'Under the phased commencement schedule of the DPDP Rules, 2025, institutional setup rules are effective from 13 November 2025, Consent Manager rules from 13 November 2026, and core operational rules covering detailed notices, security safeguards, breach notification, children’s data, and Data Principal rights take effect on 13 May 2027. NorthMan Analytics is preparing its processes proactively ahead of that date.',
    ],
    note: 'We process optional account and AI-submitted information based on your voluntary request/consent to use those features, and minimal security/rate-limiting metadata to maintain Platform integrity and protect free public access.',
  },
  {
    id: 'ai-processing',
    number: '4',
    title: 'AI Prompt Processing by Third-Party Providers',
    paragraphs: [
      'When you submit a query to NorthMan AI and a live generative model is active, your prompt text, limited recent thread context, and any instrument context or research holdings you attach are transmitted server-side to an external AI provider — currently Google Gemini API or, when operating in backup mode, Groq API.',
      'NorthMan Analytics operates on free-tier API plans where available and does not claim blanket zero-retention or no-training guarantees beyond the published terms of each respective provider. Do not submit confidential personal identifiers, financial account credentials, PAN/Aadhaar numbers, or sensitive business secrets into AI prompts.',
      'When all generative AI providers are unavailable or unconfigured, NorthMan AI switches to a deterministic local Data Assist mode that does not transmit prompts to external language model providers.',
    ],
  },
  {
    id: 'third-party-processors',
    number: '5',
    title: 'Service Providers vs. Market Data Feeds',
    paragraphs: [
      'Infrastructure and processing vendors involved in operating the Platform include: Google Firebase (Authentication and Cloud Firestore for optional sign-in and synced preferences), backend and frontend cloud hosting providers (such as Railway and Vercel as configured in deployment), and external AI providers (Google Gemini and Groq when active).',
      'By contrast, public financial information feeds (such as exchange quotes, AMFI NAV feeds, RBI and US Treasury yield data, SEC EDGAR filings, and financial RSS news feeds) supply market data to the Platform and are not personal-data processors receiving your user identity.',
    ],
  },
  {
    id: 'storage-location',
    number: '6',
    title: 'Where Information Is Stored',
    bullets: [
      'Browser storage: Preferences, local watchlists, local portfolio notes, and guest session identifiers remain in your device’s browser localStorage and Workbox PWA caches.',
      'Server-side SQLite databases: NorthMan AI threads, hashed rate-limit windows, response cache entries, and Paper Trading records are stored on the backend server’s persistent volume.',
      'Cloud authentication/database: Optional Google Sign-In credentials and synced preference records are handled by Google Firebase services, which may process data outside India subject to Google’s cloud infrastructure terms.',
    ],
  },
  {
    id: 'rate-limits-caching',
    number: '7',
    title: 'Anonymous Rate Limiting & Response Caching',
    paragraphs: [
      'To protect public guest access and stay within free-tier AI budgets, the backend tracks anonymous daily and per-minute query counts using keyed cryptographic hashes (HMAC-SHA256) of the guest/user identifier and request IP address rather than storing raw IP addresses inside the AI quota table.',
      'Standalone, non-private, single-turn queries (excluding queries with attached portfolios or multi-turn personal context) may be cached in server-side SQLite with short freshness lifetimes (around 90 seconds for market-sensitive queries and up to 24 hours for conceptual financial definitions).',
    ],
  },
  {
    id: 'security',
    number: '8',
    title: 'Security Safeguards',
    paragraphs: [
      'Measures implemented in the codebase include server-side isolation of all API keys (never embedded in browser bundles), HTTPS/TLS transport in production, Bearer token verification via Firebase Admin/JWT checks for authenticated Paper Trading routes, strict per-UID and per-guest-session query isolation, input validation, and origin/CORS controls.',
      'No internet-connected system can guarantee absolute security. If a security incident impacting user data occurs, NorthMan Analytics will take prompt remediation steps and make notifications required under applicable Indian law.',
    ],
  },
  {
    id: 'retention-deletion',
    number: '9',
    title: 'Retention & Deletion',
    bullets: [
      'AI rate-limit hash entries are pruned automatically once older than 24 hours.',
      'Cached AI responses are deleted automatically when their freshness window expires.',
      'Guest and signed-in AI conversation threads remain available until deleted by the user via the Clear History / Delete controls or requested via email.',
      'Signed-in Paper Trading profiles and records can be exported or deleted directly through Paper Trading account settings.',
      'Browser localStorage and PWA caches can be cleared anytime from your browser settings.',
    ],
  },
  {
    id: 'children',
    number: '10',
    title: 'Children’s Privacy',
    paragraphs: [
      'NorthMan Analytics is designed for general financial education and research by adults and is not intentionally directed at children under 18 years of age. We do not knowingly seek to collect personal data from minors for account creation.',
    ],
  },
  {
    id: 'rights',
    number: '11',
    title: 'Your Privacy Rights',
    paragraphs: [
      'Depending on applicable law, you may request access to, correction of, export of, or deletion of personal data associated with your authenticated account or direct email communications, and you may withdraw consent by signing out and deleting local/account data. Detailed instructions are published in our Privacy Rights & Grievance Information page.',
    ],
  },
  {
    id: 'updates-contact',
    number: '12',
    title: 'Policy Updates & Contact',
    paragraphs: [
      'We may revise this Privacy Policy to reflect operational, technical, or regulatory changes (including upcoming DPDP Rules obligations effective 13 May 2027). For any privacy questions, contact northmananalytics@gmail.com.',
    ],
  },
];

export const RISK_DISCLOSURE_SECTIONS: LegalSectionItem[] = [
  {
    id: 'regulatory-boundary',
    number: '1',
    title: 'Non-Advisory Regulatory Status',
    paragraphs: [
      'NorthMan Analytics is an independent financial research, telemetry, and educational platform operating as a registered MSME in India (Udyam Reg: UDYAM-MH-17-0267029). NorthMan Analytics is NOT registered with SEBI as an Investment Adviser, Research Analyst, Stock Broker, Portfolio Manager, or Credit Rating Agency.',
      'Nothing presented on the Platform — including charts, valuation ratios, sector heatmaps, RiskRay factor outputs, Shark Lens institutional summaries, or NorthMan AI responses — constitutes a solicitation, tip, price target, or personalized recommendation.',
    ],
  },
  {
    id: 'investment-risks',
    number: '2',
    title: 'Market, Equity & Multi-Asset Risks',
    paragraphs: [
      'Investing and trading in financial markets carry substantial risk, including loss of principal. Equity securities fluctuate with business performance, macroeconomic conditions, liquidity, and sentiment. Mutual funds and ETFs remain exposed to underlying asset-class risk, tracking differences, fees, and manager decisions.',
      'Debt instruments, corporate bonds, NCDs, and sovereign securities carry interest-rate duration risk, reinvestment risk, liquidity risk, inflation risk, and issuer credit/default risk.',
    ],
  },
  {
    id: 'data-latency',
    number: '3',
    title: 'Delayed, Historical & Offline Data',
    paragraphs: [
      'Prices, NAVs, index levels, yields, and ratios displayed across NorthMan Analytics may reflect delayed public feeds, end-of-day closes, or prior periodic disclosures depending on exchange trading hours and upstream availability.',
      'When installed or cached as a Progressive Web App (PWA), previously fetched snapshots may remain viewable offline. Cached or delayed data must never be treated as executable live brokerage quotes.',
    ],
  },
  {
    id: 'ratios-methodologies',
    number: '4',
    title: 'Analytical Ratios, DCF & Methodology Limits',
    paragraphs: [
      'Quantitative metrics (such as P/E, P/B, ROE, ROCE, YTM, modified duration, convexity, DV01, volatility, and correlation) depend on accounting definitions, day-count conventions, lookback windows, and upstream filing completeness. Missing inputs are labeled UNAVAILABLE rather than replaced with zeros.',
      'Bond yield/shock calculations assume parallel yield-curve shifts and scheduled coupon payments without issuer default or call/put exercise unless explicitly disclosed.',
    ],
  },
  {
    id: 'riskray-sharklens',
    number: '5',
    title: 'RiskRay & Shark Lens Disclosures',
    paragraphs: [
      'RiskRay presents structured risk-factor diagnostics derived from disclosed inputs and market metrics. Shark Lens aggregates publicly disclosed institutional ownership, regulatory filings, and bulk/block activity; it does not imply access to private holdings, future trading intentions, or guaranteed outperformance.',
    ],
  },
  {
    id: 'ai-risk',
    number: '6',
    title: 'AI-Generated Synthesis Risks',
    paragraphs: [
      'NorthMan AI relies on probabilistic language models when live providers are available. Outputs can misinterpret context, omit material risks, or summarize incomplete external news. Treat AI responses strictly as starting points for independent verification.',
    ],
  },
  {
    id: 'past-performance',
    number: '7',
    title: 'No Guarantee of Future Returns',
    paragraphs: [
      'Past performance, back-tested comparisons, rolling return histories, and educational worked examples (clearly labeled as illustrative) do not guarantee future returns or protect against downside losses.',
    ],
  },
  {
    id: 'paper-simulation',
    number: '8',
    title: 'Paper Trading Simulator Warning',
    paragraphs: [
      'Simulated Paper Trading uses virtual capital exclusively. Zero emotional, liquidity, tax, brokerage, or market-impact pressures apply in the same manner as real capital execution.',
    ],
  },
  {
    id: 'independent-advice',
    number: '9',
    title: 'Verify Independently & Consult Professionals',
    paragraphs: [
      'Before making any financial commitment, verify primary disclosures directly on official exchange, AMFI, RBI, SEBI, or SEC portals, and consider consulting a qualified, SEBI-registered adviser or licensed tax/legal professional suited to your jurisdiction and risk profile.',
    ],
  },
  {
    id: 'contact',
    number: '10',
    title: 'Reporting Data Errors',
    paragraphs: [
      'If you observe a suspected pricing anomaly, stale filing, or calculation defect, please email northmananalytics@gmail.com with the route URL and instrument symbol so our team can investigate.',
    ],
  },
];

export const AI_DISCLOSURE_SECTIONS: LegalSectionItem[] = [
  {
    id: 'how-it-works',
    number: '1',
    title: 'How NorthMan AI Works',
    paragraphs: [
      'NorthMan AI is a financial research assistant designed to answer conceptual questions, inspect market context, and synthesize information retrieved from NorthMan’s backend analytical tools.',
      'To maintain zero-cost public access, the orchestration layer routes requests across independent free-tier generative AI providers — Google Gemini as the primary provider (with tool-calling support) and Groq as an optional text-only backup provider — and falls back to a deterministic local Data Assist mode when live language models are unavailable.',
    ],
  },
  {
    id: 'external-processing',
    number: '2',
    title: 'External Provider Processing',
    paragraphs: [
      'Queries handled by Gemini or Groq are transmitted over HTTPS from NorthMan’s backend server to those respective providers. API keys are never exposed to the user’s browser.',
      'Do not enter personal identification numbers, banking credentials, brokerage logins, tax IDs, or confidential non-public information into NorthMan AI prompts.',
    ],
  },
  {
    id: 'data-assist',
    number: '3',
    title: 'Deterministic Data Assist Mode',
    paragraphs: [
      'When live generative AI providers are unconfigured, rate-limited, cooling down, or temporarily unreachable, NorthMan AI switches automatically to Data Assist. Data Assist is NOT a generative language model: it uses deterministic rules, NorthMan’s built-in RiskRay taxonomy, exact ratio formulas, and existing market endpoints to answer supported lookups honestly.',
      'If a question requires open-ended narrative synthesis during Data Assist mode, the interface explicitly declines to fabricate an analytical verdict and labels the response clearly with a “Deterministic Fallback” indicator.',
    ],
  },
  {
    id: 'limitations',
    number: '4',
    title: 'Accuracy, Completeness & Hallucination Risk',
    paragraphs: [
      'Generative AI outputs are probabilistic and may occasionally produce inaccurate calculations, misread filing nuances, or incomplete interpretations. Backup text-only responses do not invoke live market tools and cannot verify intraday prices or breaking news.',
      'Always cross-check material numbers, dates, regulatory statuses, and disclosures against primary exchange or regulatory filings.',
    ],
  },
  {
    id: 'availability',
    number: '5',
    title: 'Zero-Budget Free-Tier Availability',
    paragraphs: [
      'NorthMan AI operates without paid AI subscriptions or automatic paid billing. Consequently, upstream provider quotas, latency spikes, or temporary outages can reduce availability without advance notice.',
    ],
  },
  {
    id: 'guest-limits',
    number: '6',
    title: 'Anonymous Usage Limits & Caching',
    paragraphs: [
      'Public guest access remains free and requires no mandatory registration. Server-side persistent limits apply (default configuration: 10 requests per day, 2 requests per minute, up to 4,000 characters per prompt) to keep the service fair for everyone.',
      'Repeated standalone, non-private queries may be served from a short-lived server-side cache and labeled “Cached” in the interface. Private multi-turn threads and attached research portfolios are never shared across users.',
    ],
  },
  {
    id: 'non-advisory',
    number: '7',
    title: 'No Personalized Financial Advice',
    paragraphs: [
      'NorthMan AI does not execute trades, access Paper Trading accounts, or provide personalized investment recommendations.',
    ],
  },
  {
    id: 'feedback',
    number: '8',
    title: 'Reporting AI Issues',
    paragraphs: [
      'To report an inaccurate answer or safety concern, please write to northmananalytics@gmail.com with a brief description of the prompt and observed output.',
    ],
  },
];

export const COOKIES_STORAGE_SECTIONS: LegalSectionItem[] = [
  {
    id: 'summary',
    number: '1',
    title: 'No Tracking or Advertising Cookies',
    paragraphs: [
      'Based on the NorthMan Analytics application codebase, NorthMan Analytics sets zero first-party tracking cookies, zero advertising cookies, and loads no third-party analytics trackers (such as Google Analytics, Mixpanel, or Meta Pixel).',
      'Because no non-essential cookies or behavioral ad trackers are used, NorthMan Analytics does not display an intrusive cookie-consent popup.',
    ],
  },
  {
    id: 'localstorage-inventory',
    number: '2',
    title: 'Browser localStorage & sessionStorage Inventory',
    paragraphs: [
      'The Platform uses strictly functional browser storage to remember interface choices and local workspace items directly on your device:',
    ],
    table: {
      headers: ['Storage Key', 'Type', 'Purpose', 'Cleared on Sign-Out?'],
      rows: [
        ['northman_theme_pref_v1', 'localStorage', 'Remembers Dark, Light, or System theme preference.', 'No (device preference)'],
        ['northman_settings_v1', 'localStorage', 'Stores non-sensitive UI display settings.', 'No (device preference)'],
        ['northman_watchlists_v1', 'localStorage', 'Saves local guest watchlist instruments.', 'No (device data)'],
        ['northman_portfolio_v1', 'localStorage', 'Stores local research portfolio notes.', 'No (device data)'],
        ['northman_fi_research_portfolio_v1', 'localStorage', 'Stores fixed-income calculator research holdings.', 'No (device data)'],
        ['northman_ai_guest_session_v1', 'localStorage', 'Random identifier keeping a guest’s AI threads separate.', 'No (device data)'],
        ['northman_paper_active_account_id', 'localStorage', 'Tracks selected virtual Paper Trading account.', 'Yes'],
        ['northman_paper_recent_tickers', 'localStorage', 'Stores recent Paper Trading ticker lookups.', 'Yes'],
        ['nm_intro_seen_v1', 'sessionStorage', 'Runs the short brand opening animation once per browser tab session.', 'Yes (tab close)'],
      ],
    },
  },
  {
    id: 'firebase-storage',
    number: '3',
    title: 'Authentication SDK Storage (Optional Sign-In)',
    paragraphs: [
      'Only if you voluntarily sign in with Google, the Google Firebase Authentication and Cloud Firestore SDKs may use browser IndexedDB and localStorage internally to maintain your authenticated session token securely.',
    ],
  },
  {
    id: 'pwa-caches',
    number: '4',
    title: 'Service Worker & Offline PWA Caches',
    paragraphs: [
      'To improve loading speed and enable offline viewing of visited pages, NorthMan’s Progressive Web App service worker (Workbox) maintains functional caches:',
    ],
    bullets: [
      'App shell precache (static JS/CSS/icon bundles for fast repeat loading).',
      'google-fonts-cache & gstatic-fonts-cache (web font stylesheets and font files).',
      'northman-api-read-cache (short-lived read cache for eligible public market data API responses; never treated as guaranteed live quotes).',
    ],
  },
  {
    id: 'third-party-embeds',
    number: '5',
    title: 'External Links & Embedded Media',
    paragraphs: [
      'If you click an external link to an official filing, regulator portal, or news publisher, that destination site operates under its own cookie and privacy policy. Educational media embeds, if opened, may apply the host platform’s standard storage rules.',
    ],
  },
  {
    id: 'managing-storage',
    number: '6',
    title: 'How to Clear or Manage Storage',
    paragraphs: [
      'You can inspect or delete localStorage, sessionStorage, IndexedDB, and service-worker caches at any time through your browser’s Privacy / Site Data settings. Clearing site data removes local watchlists, resets theme preferences, and generates a fresh guest AI session identifier on your next visit.',
    ],
  },
];

export const MARKET_DATA_SECTIONS: LegalSectionItem[] = [
  {
    id: 'public-and-third-party',
    number: '1',
    title: 'Sources of Financial & Market Information',
    paragraphs: [
      'NorthMan Analytics aggregates and presents financial information drawn from public disclosures, regulatory datasets, third-party data providers, and RSS news publishers — including Indian equity/index sources, global equity references (such as SEC EDGAR filings and configured market APIs), AMFI mutual fund NAV disclosures, RBI policy and Indian sovereign yield anchors, and US Treasury yield curves.',
    ],
  },
  {
    id: 'freshness-statuses',
    number: '2',
    title: 'Data Status & Freshness Taxonomy',
    table: {
      headers: ['Label', 'Meaning'],
      rows: [
        ['LIVE / DELAYED', 'Active session feed or delayed public exchange quote depending on market hours and upstream tier.'],
        ['CLOSED', 'Official last available session close outside exchange trading hours.'],
        ['HISTORICAL', 'Archived price, NAV, or yield observation for analytical lookbacks.'],
        ['DISCLOSED', 'Reported directly in public company, AMFI, or regulatory filings.'],
        ['CALCULATED', 'Derived deterministically by NorthMan formulas (e.g., DCF YTM, duration, technical indicators).'],
        ['ESTIMATED / UNAVAILABLE', 'Explicitly marked where modeled approximations apply or primary disclosures are missing.'],
      ],
    },
  },
  {
    id: 'no-affiliation',
    number: '3',
    title: 'No Official Exchange or Regulatory Affiliation',
    paragraphs: [
      'NorthMan Analytics is independent and is not affiliated with, endorsed by, or sponsored by NSE, BSE, SEBI, AMFI, RBI, NYSE, NASDAQ, the U.S. SEC, or the U.S. Department of the Treasury. All referenced trademarks remain the property of their respective owners.',
    ],
  },
  {
    id: 'proprietary-indices',
    number: '4',
    title: 'NorthMan Proprietary Indices Note',
    paragraphs: [
      'NorthMan’s curated sector benchmarks (such as Defense, Bank, and IT views) represent informational thematic groupings constructed by NorthMan Analytics. They are not official exchange-traded benchmark indices or investable products.',
    ],
  },
  {
    id: 'redistribution',
    number: '5',
    title: 'No Commercial Redistribution Rights',
    paragraphs: [
      'Information displayed on the Platform is intended for individual informational viewing. You may not scrape, re-host, sublicense, or commercially redistribute third-party market quotes, news items, or filing datasets retrieved through NorthMan Analytics.',
    ],
  },
  {
    id: 'rss-news',
    number: '6',
    title: 'Financial News & Attribution',
    paragraphs: [
      'News headlines and summaries are fetched from public RSS feeds and attributed to their originating publishers with direct outbound links where available. Headlines represent third-party reporting, not editorial endorsements by NorthMan Analytics.',
    ],
  },
  {
    id: 'corrections',
    number: '7',
    title: 'Accuracy Inquiries',
    paragraphs: [
      'If a data provider feed displays a delayed corporate action split, stale NAV, or broken attribution link, contact northmananalytics@gmail.com for verification.',
    ],
  },
];

export const PRIVACY_RIGHTS_SECTIONS: LegalSectionItem[] = [
  {
    id: 'available-rights',
    number: '1',
    title: 'Overview of User Privacy Rights',
    paragraphs: [
      'Consistent with applicable Indian law — including the Information Technology Act, 2000, the SPDI Rules, 2011, and the Digital Personal Data Protection Act, 2023 (with operational DPDP Rules taking effect in stages through 13 May 2027) — users may inquire about personal data processed by NorthMan Analytics, request correction or erasure where applicable, withdraw optional consent, and raise grievances.',
    ],
  },
  {
    id: 'self-serve-vs-email',
    number: '2',
    title: 'Self-Serve Controls vs. Email Requests',
    table: {
      headers: ['Request Type', 'How to Complete It', 'Channel'],
      rows: [
        ['Delete AI conversation threads (Guest or Signed-In)', 'Available immediately via NorthMan AI sidebar Delete / Clear History controls.', 'Self-Serve in App'],
        ['Export Paper Trading account data', 'Download structured JSON export via Paper Trading account settings (`/api/paper/profile/export`).', 'Self-Serve (Signed-In)'],
        ['Delete Paper Trading profile & simulator records', 'Delete permanently via Paper Trading account settings (`/api/paper/profile`).', 'Self-Serve (Signed-In)'],
        ['Clear local watchlists, portfolios & theme preferences', 'Clear site storage in your browser settings.', 'Browser Controls'],
        ['Request full Firebase Auth identity removal or privacy inquiry', 'Send an email from the registered address requesting verification and erasure.', 'northmananalytics@gmail.com'],
        ['Ask about guest AI quota hashes or log retention', 'Email with approximate date/time (no sensitive IDs needed).', 'northmananalytics@gmail.com'],
      ],
    },
  },
  {
    id: 'consent-withdrawal',
    number: '3',
    title: 'Withdrawing Consent',
    paragraphs: [
      'Because core market research requires no account, you may withdraw optional account-based consent at any time by signing out, deleting your Paper Trading profile, clearing AI threads, and clearing browser storage. Withdrawing consent does not affect the lawfulness of prior processing carried out while your account was active.',
    ],
  },
  {
    id: 'verification',
    number: '4',
    title: 'Identity Verification & Safety',
    paragraphs: [
      'To prevent unauthorized deletion or disclosure of another individual’s workspace, email requests regarding authenticated accounts must originate from the Google email address linked to that account or pass reasonable ownership confirmation. Never email passwords, OTPs, PAN cards, or banking credentials.',
    ],
  },
  {
    id: 'grievance-channel',
    number: '5',
    title: 'Grievance Redressal Contact',
    paragraphs: [
      'Please send privacy complaints, data-correction notices, or legal inquiries directly to our official contact address:',
    ],
    bullets: [
      'Organization: NorthMan Analytics (MSME Udyam Reg: UDYAM-MH-17-0267029)',
      'Email: northmananalytics@gmail.com (Subject line: “Privacy / Grievance Notice”)',
      'Operational Region: Nalasopara West, Palghar, Maharashtra, India — PIN 401203',
    ],
    note: 'Please include a clear description of the page, issue, and requested action so we can acknowledge and review your message promptly.',
  },
  {
    id: 'statutory-escalation',
    number: '6',
    title: 'Statutory Remedies',
    paragraphs: [
      'Nothing in this document limits any statutory right or escalation remedy available to you under applicable Indian data-protection or information-technology law, including future mechanisms activated before the Data Protection Board of India under the DPDP Act, 2023 and DPDP Rules, 2025.',
    ],
  },
  {
    id: 'updates',
    number: '7',
    title: 'Future Contact Updates',
    paragraphs: [
      'As statutory requirements evolve — including designated grievance officer publication rules becoming effective on 13 May 2027 — NorthMan Analytics will update this page with the latest verified contact details.',
    ],
  },
];
