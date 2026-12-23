# NorthMan Analytics — IPO Data Coverage & Limitations

Last updated: 2026-12-21

This document transparently reports what the IPO Intelligence Centre automates, what is curated from verified disclosures, what is provided strictly through official outbound links, and what is currently unavailable under the **₹0 budget** and **no unauthorised scraping** policies.

## 1. Automated (Zero-Cost & Permitted)
- **SEBI Official Regulatory Announcements**: Filtered from `https://www.sebi.gov.in/sebirss.xml` for public-issue, IPO, ICDR, DRHP, RHP, prospectus, and listing updates. Cached server-side with timeout, retry cap, backoff, and freshness status (`verified` / `stale` / `unavailable`).
- **Public IPO News Headlines**: Filtered from NorthMan's existing `newsService.ts` RSS aggregator. Any headline referencing GMP, grey market, Kostak, or subject-to-sauda is automatically stripped.
- **Deterministic Financial & Valuation Engine**: Pure mathematical calculation of revenue growth, EBITDA/PAT margins, Debt-to-Equity, ROE, ROCE, net debt, free cash flow, post-issue market cap, P/E, P/B, EV/EBITDA, Fresh vs OFS split, use-of-proceeds reconciliation, and listing/post-listing returns — available both on IPO detail pages and inside the interactive IPO Calculator.

## 2. Manually Verified Archival Reference Records
To demonstrate complete research depth without inventing data or scraping restricted exchange feeds, the database ships with **3 verified, balanced historical Indian Mainboard reference records** spanning positive, slightly negative, and sharply negative listing outcomes:
1. **Bajaj Housing Finance Limited** (Listed Sep 16, 2024 — positive listing outcome)
2. **Hyundai Motor India Limited** (Listed Oct 22, 2024 — slightly negative listing outcome, 100% OFS)
3. **One97 Communications Limited (Paytm)** (Listed Nov 18, 2021 — negative listing outcome)

**Important coverage disclosure:** These 3 records are **curated archival reference studies**, NOT a complete directory of all Indian Mainboard or SME IPOs. Granular sub-items without an exact verified RHP page citation in this release (such as individual anchor investor line items, daily subscription history, full 3-year cash-flow tables, or quarterly peer matrices) are explicitly marked `unavailable` or `source_permission_pending` — never invented or interpolated.

## 3. Link-Only (Source Permission Pending)
- **Live Upcoming / Open Mainboard & SME IPO Calendars**: NSE (`nseindia.in`) and BSE (`bseindia.com` / `bsesme.com`) prohibit automated extraction without licensing agreements. NorthMan provides clearly labelled outbound links rather than scraping.
- **Category-wise Live Subscription (QIB / NII / RII)**: Requires licensed exchange data feed for redistribution. Users are linked directly to official NSE/BSE public issue pages.
- **Allotment Status Lookup**: NorthMan intentionally **does not** collect PAN, application numbers, or bank account details. Users are redirected directly to official registrars (KFin Technologies, MUFG Intime, Bigshare Services, Cameo Corporate Services).
- **Real-Time / Intraday Post-Listing Quotes**: Not redistributed from unlicensed exchange feeds.

## 4. Explicitly Excluded (By Product Policy)
- **Grey Market Premium (GMP)**, **Kostak rates**, **subject-to-sauda rates**, unofficial listing-gain estimates, and social-media sentiment indicators.
- **"Subscribe / Avoid / Buy"** ratings, target prices, popularity/trending rankings, or fabricated risk scores.
- **International IPO markets** (architecture is extensible via `country`/`currency` fields, but Phase 3 scope is strictly India).

## 5. Unavailable / Pending Inputs for Full Live Coverage
To graduate from archival reference studies + official RSS/links to full live Indian Mainboard & SME coverage, NorthMan would need one or more of:
1. A written commercial or academic data licence with NSE Data & Analytics Ltd. and/or BSE Information Products.
2. A structured, manually verified editorial workflow extracting audited/restated line items with exact PDF page numbers from official SEBI DRHP/RHP/Prospectus filings.
3. Written permission for automated syndication of issuer filing metadata if extending beyond SEBI's general RSS feed.

## 6. Document & Input Safety
- Server-side PDF metadata validation rejects non-PDF MIME types, files exceeding 50 MB, unsafe URL schemes (`javascript:`, `data:`), path-traversal names, and loopback/private network URLs.
- AI briefs treat prospectus text and announcements as untrusted data and strictly separate disclosed facts, calculated values, and investigative questions.
