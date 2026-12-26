# NorthMan Economia

**Tagline:** *Understand the World Through Economics.*

NorthMan Economia is an integrated, visually distinct global economic observatory inside NorthMan Analytics. It keeps its bright editorial visual system strictly isolated inside `.economia-root` CSS variables so the dark NorthMan Financial Terminal remains completely unchanged.

## Architecture

- **Frontend (`src/economia/`)**:
  - `economia.css`: Isolated light editorial palette (`#F7F9FC` canvas, `#FFFFFF` cards, `#14243A` ink, `#356AE6` cobalt, `#16A394` teal, `#B9821F` ochre).
  - `EconomiaIntroTransition.tsx`: ~2-second animated SVG meridian globe transition between Terminal and Economia with Skip button, keyboard dismissal (`Escape`/`Enter`/`Space`), `sessionStorage` gate (`nm_economia_intro_v1`), and reduced-motion bypass.
  - `EconomiaWorldMap.tsx`: Offline Natural Earth 110m choropleth map via `world-atlas/countries-110m.json` and `topojson-client` (zero external map CDN or API keys).
  - `EconomiaChart.tsx`: Editorial SVG line, area, bar, and multi-country comparison charts with crosshair tooltips and dashed projection segments.
  - **Routes**:
    - `/economia` — Overview masthead, real coverage strip, world atlas, world aggregate snapshot, global leaderboards, recent verified updates.
    - `/economia/intro` — Branded transition route (`?mode=to-economia|to-terminal&next=...`).
    - `/economia/countries` — Directory strictly separating Countries, Territories, and Regional/Economic/World Aggregates.
    - `/economia/countries/:countrySlug` — Economy profile, headline macro cards, interactive chart, 15-domain coverage matrix, filterable series table.
    - `/economia/indicators` — Full-text indicator explorer with synonym expansion, provider/category/frequency facets, pagination.
    - `/economia/indicators/:indicatorId` — Indicator metadata, methodology, lazy observation retrieval, chart, attribution bar, CSV export (when licensed), observation table.
    - `/economia/compare` — Side-by-side comparison (up to 6 economies) with automatic comparability warnings.
    - `/economia/rankings` — Country-only leaderboards with exact-year filter, region filter, and aggregate exclusion.
    - `/economia/developments` — Verified statistical synchronization log.
    - `/economia/sources` — Honest provider registry, licensing, rights classifications, live health, dataset list, and sync jobs.

- **Backend (`server/services/economia/` & `server/routes/economiaRoutes.ts`)**:
  - Persistent SQLite database (`node:sqlite` `DatabaseSync`) at `ECONOMIA_DB_PATH` (auto-uses `/data/economia.sqlite` when a writable `/data` volume is mounted; local dev fallback: `server/data/northman-economia.sqlite`) with WAL mode, foreign keys, FTS5 search index (automatic `LIKE` fallback), writability probing, and parameterized queries.
  - Strict HTTPS host allowlist (`httpClient.ts`) with retries, exponential backoff, `Retry-After` handling, circuit breaker, and per-provider quota/throttling guards (`ProviderQuotaGuard`).
  - Public read-only endpoints under `/api/economia/*`.
  - Firebase-authenticated admin-only operational endpoints under `/api/economia/admin/*`, gated by `ECONOMIA_ADMIN_EMAILS` with verified-email enforcement.
  - Clean AI query helpers (`searchEconomiaIndicatorsForAi`, `getEconomiaCountryMetricForAi`) ready for NorthMan AI integration.

## Environment Variables (All Optional)

All optional placeholders live in `.env.example` (server-side only; never prefixed with `VITE_`):
- `ECONOMIA_ADMIN_EMAILS` — Comma-, semicolon-, or newline-separated allowlist of verified Firebase administrator emails for `/api/economia/admin/*` (defaults to `northmananalytics@gmail.com` when unset/empty; fails closed if set to invalid values).
- `ECONOMIA_DB_PATH` — Persistent SQLite file path. Intended Railway volume mount is `/data` with `/data/economia.sqlite` (auto-detected if `/data` is mounted and writable; otherwise defaults to `server/data/northman-economia.sqlite`). Existing NorthMan database paths are unchanged.
- `FAOSTAT_API_TOKEN` — Optional FAOSTAT Developer Portal JWT Bearer token sent via `Authorization: Bearer <token>` and verified strictly against a live authenticated request (`https://faostatservices.fao.org/api/v1/en/domains`). Note: portal JWTs typically expire after ~60 minutes.
- `FAOSTAT_USERNAME` & `FAOSTAT_PASSWORD` — Recommended for unattended servers. Used strictly server-side against `POST https://faostatservices.fao.org/api/v1/auth/login` (`application/x-www-form-urlencoded`) with automatic in-memory JWT refresh. Takes precedence over `FAOSTAT_API_TOKEN` when both are set.
- `UN_COMTRADE_API_KEY` — Free UN Comtrade registered subscription key sent via `Ocp-Apim-Subscription-Key` header. Uses synchronous free-tier endpoints only (`/data/v1/get`), never `/bulk/` or `/async/`. Throttled (`1.5s`), cached (`30m`), capped at `450/day`.
- `WTO_API_KEY` — Free WTO Developer Portal subscription key sent via `Ocp-Apim-Subscription-Key` header to `https://api.wto.org/timeseries/v1/*`. Throttled (`>=1.1s` to respect the 1 call/sec `/data` limit) and cached (`30m`).

## Safe Database Migration & Persistence

Audited source database (`server/data/northman-economia.sqlite`):
- Exact size: `156,217,344` bytes (`148.98 MB`), WAL mode, `PRAGMA integrity_check = ok`
- Entities: `296` (`193` countries, `24` territories, `79` aggregates)
- Datasets: `139` · Indicators: `35,469` · Series: `8,879` · Observations: `214,585`

Runtime migration (`server/services/economia/economiaMigration.ts`, CLI: `npx tsx server/scripts/economiaMigrate.ts`):
- Runs at backend startup **after** volume mounting (never during `vite build`).
- Opens the source strictly `readOnly: true` and uses Node's native SQLite Backup API (`node:sqlite` `backup()`) for a WAL-consistent snapshot to a staging file.
- Checks disk space (`>= source * 1.25 + 64 MB`), runs `PRAGMA integrity_check`, verifies exact row counts, records completion in `economia_migrations`, and atomically promotes to `ECONOMIA_DB_PATH`.
- Never overwrites a non-empty destination or modifies/deletes the source database.
- Because `148.98 MB` exceeds GitHub's `100 MB` single-file limit for standard pushes, if `server/data/northman-economia.sqlite` is not bundled in the Railway container, transfer it directly onto `/data/economia.sqlite` or run `npx tsx server/scripts/economiaBootstrap.ts` on Railway after deployment.

## Lightweight Provider Health Checks & Bootstrap

Test credentialed providers with small read-only requests (zero bulk ingestion, zero secret logging):

```bash
npx tsx server/scripts/economiaCheckProviders.ts
```

To discover live metadata catalogues and ingest priority macroeconomic observations from scratch into SQLite:

```bash
npx tsx server/scripts/economiaBootstrap.ts
```
