# NorthMan Value Chain — Silver-Tier Filing Extraction Pipeline

Offline batch pipeline (`scripts/extract-value-chain.ts`) that populates **Layer 2 (`From Filings`)** inside `src/data/filingValueChains.json`, consumed automatically by `getValueChainForStock()` in `src/data/valueChainResolver.ts`.

## Strict Anti-Hallucination Contract
Every extracted edge **must** pass validation before it is written to cache **and** again at runtime:
- `sourceQuote` — exact verbatim quote (`>= 20` chars) verified to exist inside the normalized filing text.
- `period` — explicit fiscal period (e.g., `FY25`).
- `filingUrl` — valid public `http://` or `https://` URL pointing to SEC EDGAR or NSE/BSE disclosure.

## Quick Commands

### 1. Single US / ADR Ticker (SEC EDGAR 10-K / 20-F)
```bash
NORTHMAN_SEC_USER_AGENT="NorthManAnalytics/1.0 (your-email@domain.com)" \
  npx tsx scripts/extract-value-chain.ts --ticker ORCL --dry-run
```
Remove `--dry-run` to save directly into `src/data/filingValueChains.json`.

### 2. Local Indian NSE/BSE Annual Report (PDF or TXT)
```bash
npx tsx scripts/extract-value-chain.ts \
  --ticker BEL \
  --input ./reports/BEL-FY25-AR.pdf \
  --company "Bharat Electronics Ltd" \
  --country India \
  --period FY25 \
  --filing-url "https://www.nseindia.com/..."
```

### 3. Batch Scaling (Top 500 → Top 2,000 → On Demand)
```bash
# Stage 1: Top 500 liquid equities (respects SEC rate limits via --delay-ms)
npx tsx scripts/extract-value-chain.ts --tickers-file ./data/top500.txt --limit 500 --delay-ms 250

# Stage 2: Expand to Top 2,000
npx tsx scripts/extract-value-chain.ts --tickers-file ./data/top2000.txt --limit 2000 --delay-ms 250

# Optional LLM-structured extraction (still strictly verified verbatim against filing text!)
GEMINI_API_KEY="YOUR_KEY" \
  npx tsx scripts/extract-value-chain.ts --ticker CRM --use-gemini
```

## Resolution Priority in the App
1. **Gold (`Verified · FY25` / `Verified · FY25/FY26`)** — `src/data/supplyChain.ts` + `src/data/supplyChainUs.ts`
2. **Silver (`From Filings`)** — `src/data/filingValueChains.json`
3. **Bronze (`Industry Model`)** — `src/data/industryValueChains.ts` (43 blueprints covering all sectors/industries)
