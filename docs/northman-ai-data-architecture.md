# NorthMan AI — Financial Data & Tool-Calling Architecture

Last updated: 2026-12-23  
Budget constraint: ₹0 (uses existing NorthMan backend services, free-tier Gemini / Groq providers, and public/attributed sources only).

---

## 1. Audited Existing Data Services (Reused — Zero Duplication)

| Domain | Existing Service | Underlying Source | Freshness / Delay | Redistribution / Access Notes |
|---|---|---|---|---|
| Indian Security Master & Search | `server/services/securityMaster.ts` | NSE EQ/SME CSVs + Upstox instrument dumps | Periodic sync / cached | Internal symbol resolution (NSE/BSE/ISIN). |
| Multi-Asset Search | `server/services/multiAssetSearchService.ts` | Combines Indian Equities, Global Equities, Mutual Funds, ETFs, Debt | Live in-memory | Canonical resolution across asset classes. |
| Indian Equity Quotes & Profiles | `server/services/equityResearchService.ts` (`yahooSession.ts`) | Yahoo Finance chart/quoteSummary + NSE/BSE mapping | `delayed` (~15 min or EOD when closed) | Unofficial public market feed; **must** label delayed/closed status and timestamp; do not claim real-time exchange feed. |
| Global / US Equities | `server/services/globalEquityService.ts`, `secEdgarInstitutionalService.ts` | SEC EDGAR (7,378 issuers) + Yahoo Finance | `delayed` / `disclosed` | SEC EDGAR is public domain; Yahoo quotes carry delay caveats. |
| Historical Prices (OHLCV) | `equityResearchService.ts`, `globalEquityService.ts` | Yahoo Finance historical series (`1M`–`5Y`; `1W` sliced from `1M`) | Historical / EOD | Missing periods kept explicit; never fabricated. |
| Indian & NorthMan Indices | `server/services/indianIndexService.ts` | Yahoo Finance benchmarks + NorthMan proprietary index definitions | `delayed` / calculated | Proprietary index weights, constituents, and methodologies are strictly read-only. |
| Market Movers & Heatmap | `server/services/heatmapService.ts` | Aggregated NSE universe quotes & sector buckets | `delayed` | Derived advances/declines, top gainers/losers, most active. |
| Financial News | `server/services/newsService.ts` | LiveMint & Economic Times public RSS feeds | Periodic cached RSS | Untrusted external text sanitized; preserves publisher & publication date. |
| Mutual Funds | `server/services/mutualFundService.ts` | AMFI official NAV feed & historical NAV series | Daily NAV (`DISCLOSED`) | Always preserves NAV date; never treated as intraday price. |
| ETFs | `server/services/etfResearchService.ts` | Exchange market quote + AMFI official NAV | `delayed` + daily NAV | Market price strictly distinguished from NAV; iNAV marked unavailable when absent. |
| Debt / Fixed Income | `server/services/debtSecuritiesService.ts`, `fixedIncomeService.ts` | RBI policy corridor, T-Bills, G-Sec, US Treasury par curve, DCF engine | Daily / disclosed | Deterministic YTM, duration, convexity, DV01 calculations. |
| FX Rates | `server/services/fxService.ts` | Public FX snapshots | `delayed` | Reference rates only. |
| IPO Research Library | `server/services/ipoService.ts`, `server/services/ipoStore.ts` | SQLite relational DB (`1,307` SEBI-indexed issues, `1,713` filings, `sebiEnrichedProfiles.json` snapshot) | Verified per-document | Official SEBI PDF links & parsed financial/risk disclosures with page refs. Unenriched filings honestly marked `documents_available`. |
| RiskRay | `src/data/indicesData.ts`, `src/utils/multiAssetRiskRay.ts` | Deterministic RiskRay taxonomy & calculators | Calculated | Read-only; AI may never invent or alter RiskRay scores. |
| Shark Lens | `server/services/sharkLensService.ts` | SEC 13F / Form 4 & India institutional disclosures | Disclosed filings | Evidence class preserved; never implies confidential holdings. |

---

## 2. Identified Failure Points (Pre-Reform Baseline)

1. **No deterministic retrieval-first pre-fetch**: `northmanAiOrchestrator.ts` relied solely on Gemini voluntarily issuing a tool call. Under transient demand, lite-model routing, or phrasing ambiguity, market-price questions (e.g., *"What is the current price of HDFC Bank?"*) could be answered without a quote tool call.
2. **Groq had zero tool access and zero retrieved data**: On failover from Gemini to Groq (`503`/timeout), Groq ran in text-only mode with an instruction refusing to state live numbers, even though NorthMan's own backend quote service was completely healthy.
3. **Provider-coupled tool schema**: Tool declarations existed only in `@google/genai` `FunctionDeclaration` format rather than a provider-independent internal registry shared by Gemini and Groq.
4. **Missing `get_ipo_research` tool**: NorthMan AI had zero access to the 1,307-record IPO SQLite database or the parsed SEBI prospectus research profiles.
5. **Ambiguity handling**: Broad queries such as *"What is HDFC trading at?"* risked silently picking one entity rather than identifying competing listed securities (`HDFCBANK`, `HDFCLIFE`, `HDFCAMC`, `HDB`) and asking for clarification.
6. **Data Assist quote rendering on dual-provider failure**: Pre-fetched verified quotes needed a clean deterministic response renderer labelled explicitly as a **Data Service Response** (never as AI-generated).

---

## 3. Target Architecture (Implemented)

```text
USER QUESTION
      |
      v
NORTHMAN AI REQUEST GATEWAY (guest-accessible, separate minute/daily limits)
      |
      v
INTENT PLANNER + SECURITY RESOLVER
      |
      +---> Ambiguous entity (e.g. "HDFC") ---> Direct clarification with real candidates
      |
      v
RETRIEVAL-FIRST PRE-FETCH (deterministic for price, comparison, history,
                           fundamentals, movers, indices, news, MF, ETF,
                           IPO, RiskRay, Shark Lens)
      |
      v
PROVIDER-INDEPENDENT TOOL REGISTRY (`server/services/aiToolRegistry.ts`)
  - Canonical schema, allowlist, strict argument validation, timeouts,
    max payload truncation, read-only execution, provenance audit trace
  - Translators: toGeminiFunctionDeclarations() & toGroqToolDefinitions()
      |
      +----------------------------+
      |                            |
      v                            v
   GEMINI                        GROQ
(function calling)       (OpenAI-compat tool_calls)
      |                            |
      +-------------+--------------+
                    |
                    v
         VALIDATED DATA + EXPLANATION
    (Dual-provider failure -> deterministic
     Data Service quote/research summary,
     clearly labelled non-AI)
```

---

## 4. Security & Integrity Guardrails

- All tool executions are **read-only**, server-side, allowlisted, and schema-validated.
- Model-generated tool arguments are treated as untrusted input (stripped, length-capped, typed, timeout-guarded).
- **Strictly disallowed**: arbitrary SQL, arbitrary URL fetches, shell commands, secret/env reads, database mutations, or code execution.
- Source timestamps, `delayed` / `closed` / `historical` / `disclosed` labels, currencies, reporting periods, and PDF page references are preserved verbatim.
- Missing metrics remain `UNAVAILABLE` — never defaulted to zero or fabricated.
- Provider health counters track `configured`, `successes`, `failures`, `rateLimits`, `circuitOpen`, and `lastCategory` separately from key presence; API keys are never logged or returned.
