# NorthMan Analytics — Internal Legal Review Checklist

> **INTERNAL DOCUMENT — DO NOT EXPOSE AS A PUBLIC ROUTE.**
> Prepared on **20 December 2026** alongside the Legal & Privacy Infrastructure update.
> This document is an engineering and compliance audit aid, not formal legal advice. Engage qualified Indian legal counsel to review and sign off on statutory items prior to commercial monetization, paid plans, or large-scale public marketing.

---

## 1. Verified Business & Organization Facts (Currently Used in Published Docs)

| Field | Verified Value | Source in Codebase |
| --- | --- | --- |
| Brand / Enterprise Name | `NorthMan Analytics` | `src/data/aboutNorthManData.ts` |
| Tagline | `Clarity. Intelligence. Execution.` | `src/components/ui/BrandMark.tsx` |
| Udyam Registration No. | `UDYAM-MH-17-0267029` | `src/data/aboutNorthManData.ts` |
| Enterprise Classification | Micro Enterprise (MSME, Services, FY 2026–27) | `src/data/aboutNorthManData.ts` |
| NIC Activity Codes | `63121`, `63122` | `src/data/aboutNorthManData.ts` |
| Registration Date | `9 December 2026` | `src/data/aboutNorthManData.ts` |
| Commencement Date | `10 December 2025` | `src/data/aboutNorthManData.ts` |
| Broad Operational Location | Nalasopara West, Palghar, Maharashtra, India — PIN 401203 | `src/data/aboutNorthManData.ts` |
| Public Contact Email | `northmananalytics@gmail.com` | `src/data/aboutNorthManData.ts` |
| Authorized Founder Name | `Manas Shukla` (used on About page only — not listed as corporate officer) | `src/pages/AboutPage.tsx` |

## 2. Missing / Owner Action Required Before Publishing Statutory Updates

Do **NOT** display raw placeholder brackets on public legal pages. Track and resolve them here:

- [ ] **Formal Legal Entity Structure**: Confirm whether operating as a Sole Proprietorship under Udyam or later incorporated (LLP / Private Limited Company) and update Terms/Privacy entity wording once incorporated.
- [ ] **Named Grievance Officer / Privacy Contact**: Appoint and publish a designated Grievance Officer name (if required under IT (Intermediary Guidelines) / SPDI Rules 2011 or DPDP Act Rules effective May 13, 2027) plus response SLA confirmation.
- [ ] **Physical Service Address**: Confirm with counsel whether a dedicated business/registered correspondence address (beyond city/district/PIN) should be published for statutory notices without exposing a personal residence.
- [ ] **Formal Dispute Resolution / Arbitration Venue**: Confirm whether Maharashtra / Palghar courts alone govern or if institutional arbitration is preferred for any future paid tier.
- [ ] **Minimum Age Verification**: Current Terms state platform access is intended for users capable of entering a binding contract under the Indian Contract Act, 1872 (18+). Confirm whether parental consent mechanics are required if minors are intentionally targeted.
- [ ] **SEBI Boundary Review**: Confirm with counsel that NorthMan Analytics' public analytics, RiskRay factor taxonomy, Shark Lens disclosures, proprietary sector indices, and AI-assisted synthesis stay cleanly within general informational/educational boundaries and do not trigger Investment Adviser (IA) or Research Analyst (RA) registration obligations.
- [ ] **NorthMan Proprietary Indices Methodology Verification**: Ensure constituents, weighting rules, base dates, and rebalancing notes published on `/indices` and `/methodology` reflect real rules and include appropriate index disclaimer language.
- [ ] **Data Retention Schedule & Automated Purging**: Confirm exact retention durations for:
  - Server-side SQLite AI conversation history (`NORTHMAN_AI_DB_PATH`)
  - Server-side SQLite rate-limit hashes (`ai_rate_windows` — auto-pruned after 24h)
  - Server-side SQLite response cache (`ai_response_cache` — TTL 90s market / 24h conceptual)
  - Paper Trading SQLite database (`PAPER_DB_PATH`)
  - Firebase Authentication & Firestore records
  - Hosting / reverse-proxy access logs (Railway / Vercel)
- [ ] **CERT-In Directions (28 April 2022) Readiness**: Verify with Railway / Vercel hosting plans whether ICT logs are retained for 180 days within Indian jurisdiction (or evaluate legal applicability to a micro-enterprise research portal with zero brokerage execution).
- [ ] **AI Provider Terms Review**: Verify current free-tier data-handling / training / retention terms for **Google Gemini API** and **Groq API** before claiming zero-retention or no-training assurances (published AI Disclosure & Privacy Policy intentionally refrain from making unverified zero-retention claims).
- [ ] **Account Deletion Workflow**: Signed-in users already have self-serve `DELETE /api/paper/profile` and `DELETE /api/ai/conversations`. Confirm manual runbook for deleting Firebase Auth accounts and fulfilling email erasure requests sent to `northmananalytics@gmail.com`.

## 3. Indian Legal Applicability Matrix (Reference Date: 20 December 2026)

| Law / Instrument | Status on 20 Dec 2026 | Key Implication for NorthMan |
| --- | --- | --- |
| **Information Technology Act, 2000** & **SPDI Rules, 2011** | In force | Reasonable security practices, published privacy policy, lawful disclosure, grievance contact. |
| **Digital Personal Data Protection Act, 2023 (DPDP Act)** | Enacted | Core framework for digital personal data processing in India; implemented via phased DPDP Rules. |
| **DPDP Rules, 2025** (notified Nov 2025) | **Phased**: Rules 1, 2, 17–21 in force (13 Nov 2025); Rule 4 Consent Managers in force (13 Nov 2026); **Rules 3, 5–16, 22–23 effective 13 May 2027** | Notice, consent withdrawal, security safeguards, breach reporting, children's data, and Data Principal rights rules become enforceable on **13 May 2027** — prepare ahead of that date without misstating them as already active. |
| **CERT-In Directions, 2022** | In force | Incident reporting (6 hours for qualifying cyber incidents) and ICT log retention considerations. |
| **Consumer Protection Act, 2019** | In force (if paid goods/services offered later) | Free guest research involves no payment today; revisit consumer disclosure terms before launching paid plans. |
| **SEBI (IA / RA) Regulations** | In force | Avoid personalized buy/sell advice, target prices, portfolio management, or solicitation of client funds. |
| **Indian Contract Act, 1872** | In force | Eligibility (18+ / capacity to contract) for Terms of Use acceptance. |

## 4. Technical Data-Flow & Processor Audit (Verified from Codebase)

### 4.1 Personal Data Processors / Infrastructure
- **Google Firebase Authentication & Cloud Firestore**: Optional Google Sign-In, user UID/email/displayName/photoURL, theme/workspace preferences.
- **Railway (Node.js/Express Backend Hosting)**: Processes API requests, IP addresses (hashed in memory/SQLite via HMAC-SHA256 for AI rate limiting), and SQLite databases.
- **Vercel (Frontend Hosting — per repo config)**: Serves static web app assets.
- **Google Gemini API (`@google/genai`)**: Processes user-submitted NorthMan AI prompts and attached context/research holdings when configured and invoked.
- **Groq API (`api.groq.com`)**: Optional backup generative AI provider; processes user-submitted NorthMan AI prompts in fallback mode when `GROQ_API_KEY` is configured and invoked.

### 4.2 Market Data & Public Information Feeds (NOT Personal-Data Processors)
- Exchange/public market quote feeds, AMFI NAV feeds, RBI / US Treasury yield curves, SEC EDGAR filings, Alpaca / Massive market feeds (where configured), and public financial RSS news feeds.

### 4.3 Verified Browser Storage Audit
- **`document.cookie`**: **0 usages** in `src/`.
- **Third-party analytics / advertising trackers** (GA4, Plausible, Mixpanel, Meta Pixel, etc.): **0 usages** in `src/`.
- **Decision**: Do **NOT** deploy a cookie consent banner while zero non-essential cookies or advertising trackers exist.
- **Verified `localStorage` keys**:
  1. `northman_theme_pref_v1` (theme preference)
  2. `northman_settings_v1` (UI settings)
  3. `northman_watchlists_v1` (local watchlist items)
  4. `northman_portfolio_v1` (local research portfolio entries)
  5. `northman_fi_research_portfolio_v1` (fixed-income research holdings)
  6. `northman_ai_guest_session_v1` (random guest AI thread identifier)
  7. `northman_paper_active_account_id` (Paper Trading UI selection; cleared on sign-out)
  8. `northman_paper_recent_tickers` (Paper Trading recent symbols; cleared on sign-out)
- **Verified `sessionStorage` keys**:
  1. `nm_intro_seen_v1` (prevents repeating the brand opening animation within the same browser tab session)
- **Service Worker / Workbox PWA Caches** (`vite.config.ts`):
  - `google-fonts-cache`, `gstatic-fonts-cache`, `northman-api-read-cache`, plus app-shell precache.
- **Firebase SDK Storage**: IndexedDB / localStorage managed by Firebase Auth & Firestore when signed in.

## 5. Self-Serve Deletion / Export Reality vs Manual Requests

| Data Area | Current Capability | Endpoint / Channel |
| --- | --- | --- |
| Guest AI conversation history | Self-serve deletion | `DELETE /api/ai/conversations` (from NorthMan AI UI) |
| Signed-in AI conversation history | Self-serve deletion | `DELETE /api/ai/conversations` |
| Paper Trading data export | Self-serve JSON export | `GET /api/paper/profile/export` |
| Paper Trading account data deletion | Self-serve deletion | `DELETE /api/paper/profile` |
| Browser `localStorage` / PWA caches | User browser settings | Clear site data |
| Firebase Auth identity deletion / email inquiries | Manual email request | `northmananalytics@gmail.com` |
