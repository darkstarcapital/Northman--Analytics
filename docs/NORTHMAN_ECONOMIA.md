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
  - Single canonical SQLite database (`node:sqlite` `DatabaseSync`) at `server/data/northman-economia.sqlite` (`/app/server/data/northman-economia.sqlite` on Railway), overridable via `ECONOMIA_DB_PATH`. Uses WAL mode, foreign keys, FTS5 search index (automatic `LIKE` fallback), writability probing, and parameterized queries.
  - Safe first-start initializer (`server/services/serverDataInit.ts`) copies missing files from `server/data-seed/` (outside the `/app/server/data` Railway volume mount) into `server/data/` without ever overwriting existing persistent data.
  - Strict HTTPS host allowlist (`httpClient.ts`) with retries, exponential backoff, `Retry-After` handling, circuit breaker, and per-provider quota/throttling guards (`ProviderQuotaGuard`).
  - Public read-only endpoints under `/api/economia/*`.
  - Firebase-authenticated admin-only operational endpoints under `/api/economia/admin/*`, gated by `ECONOMIA_ADMIN_EMAILS` with verified-email enforcement.
  - Clean AI query helpers (`searchEconomiaIndicatorsForAi`, `getEconomiaCountryMetricForAi`) ready for NorthMan AI integration.

## Environment Variables (All Optional)

All optional placeholders live in `.env.example` (server-side only; never prefixed with `VITE_`):
- `ECONOMIA_ADMIN_EMAILS` — Comma-, semicolon-, or newline-separated allowlist of verified Firebase administrator emails for `/api/economia/admin/*` (defaults to `northmananalytics@gmail.com` when unset/empty; fails closed if set to invalid values).
- `ECONOMIA_DB_PATH` — Defaults to `<app>/server/data/northman-economia.sqlite` (`/app/server/data/northman-economia.sqlite` on Railway). Keep aligned with the Railway volume mount at `/app/server/data` (do **not** maintain a second Economia database at `/data/economia.sqlite`).
- `FAOSTAT_API_TOKEN` — Optional FAOSTAT Developer Portal JWT Bearer token sent via `Authorization: Bearer <token>` and verified strictly against a live authenticated request (`https://faostatservices.fao.org/api/v1/en/domains`). Note: portal JWTs typically expire after ~60 minutes.
- `FAOSTAT_USERNAME` & `FAOSTAT_PASSWORD` — Recommended for unattended servers. Used strictly server-side against `POST https://faostatservices.fao.org/api/v1/auth/login` (`application/x-www-form-urlencoded`) with automatic in-memory JWT refresh. Takes precedence over `FAOSTAT_API_TOKEN` when both are set.
- `UN_COMTRADE_API_KEY` — Free UN Comtrade registered subscription key sent via `Ocp-Apim-Subscription-Key` header. Uses synchronous free-tier endpoints only (`/data/v1/get`), never `/bulk/` or `/async/`. Throttled (`1.5s`), cached (`30m`), capped at `450/day`.
- `WTO_API_KEY` — Free WTO Developer Portal subscription key sent via `Ocp-Apim-Subscription-Key` header to `https://api.wto.org/timeseries/v1/*`. Throttled (`>=1.1s` to respect the 1 call/sec `/data` limit) and cached (`30m`).

## Railway Volume Mount (`/app/server/data`) & First-Start Seeding

Mounting a Railway volume over `/app/server/data` hides files baked into `/app/server/data` inside the image. Therefore, read-only seed copies live outside the mount in `server/data-seed/`:
- `sebiIpoArchive.json`, `sebiEnrichedProfiles.json`, `sebiEnrichedProfiles.backup.json` (synced automatically on first boot so the IPO Intelligence Centre initializes all 1,307 records cleanly).
- `northman-economia.sqlite` (if present in `server/data-seed/`, copied via Node's WAL-safe SQLite Backup API into `/app/server/data/northman-economia.sqlite` only when the destination DB is missing/empty; never overwrites existing populated data).

Note: Because the populated `northman-economia.sqlite` (`148.98 MB`) exceeds GitHub's `100 MB` single-file limit for standard pushes, either transfer it directly into `/app/server/data/northman-economia.sqlite` on Railway (e.g., via volume transfer/LFS) or run `npx tsx server/scripts/economiaBootstrap.ts` after deployment.

## Validation & Maintenance Scripts

```bash
# Verify paths, writability, disk space, Economia & IPO SQLite integrity + counts
npx tsx server/scripts/verifyServerData.ts --write-probe

# Lightweight read-only health check for FAOSTAT, WTO, and UN Comtrade (no bulk ingestion)
npx tsx server/scripts/economiaCheckProviders.ts

# Rebuild official Economia catalogues & priority observations from upstream APIs
npx tsx server/scripts/economiaBootstrap.ts
```
