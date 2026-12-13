# NorthMan Paper Trading — Firestore Security Specification

## 1. Data Invariants
1. **Strict Owner Isolation (No Blanket Reads, No PII Leaks):**
   - `/users/{userId}` and every subcollection (`/accounts/{accountId}`, `/watchlists/{watchlistId}`, `/prefs/{prefId}`) contain personal trading workspace state and user email.
   - Only `request.auth != null && request.auth.uid == userId && request.auth.token.email_verified == true` may read (`get`), create, update, or delete within `/users/{userId}/**`.
   - Blanket collection-wide reads (`allow list`) on `/users` or cross-user reads are strictly forbidden.
2. **Parent Existence & Ownership Gate:**
   - Every subcollection write checks both path equality (`request.auth.uid == userId`), `incoming().ownerUid == request.auth.uid`, and parent document verification via `get(/databases/$(database)/documents/users/$(userId)).data.ownerUid == request.auth.uid`.
3. **Immutable Ownership & Creation Timestamps:**
   - `ownerUid`, `accountId` (on accounts/watchlists), and `createdAt` can never change on update.
   - `createdAt` on create and `updatedAt` on both create and update must equal server `request.time`.
4. **Strict Key Whitelists, Type Validation & Resource Poisoning Guards:**
   - All path IDs match `^[a-zA-Z0-9_\\-]+$` and `.size() <= 128`.
   - Every string validates `.size()` bounds; arrays (such as `tickers`) are capped at `<= 50` entries with first-element type checks when non-empty.
   - Unknown keys ("shadow fields" such as `role`, `isAdmin`, `bypassMargin`) are rejected via `keys().hasOnly(...)` and `affectedKeys().hasOnly(...)`.

## 2. Dirty Dozen Security Test Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Read (`/users/userA`)** — Missing `request.auth`.
2. **Cross-User PII Read (`userB` reads `/users/userA`)** — Fails `request.auth.uid == userId`.
3. **Unverified Email Write (`email_verified: false` creates `/users/userA`)** — Fails `email_verified == true`.
4. **Identity Spoof Create (`userB` creates `/users/userB` with `ownerUid: "userA"`)** — Fails `ownerUid == request.auth.uid`.
5. **Shadow Privilege Field (`isAdmin: true` in `/users/userA`)** — Fails `keys().hasOnly(...)`.
6. **Timestamp Forgery (`createdAt` client string instead of `request.time`)** — Fails `createdAt == request.time`.
7. **ID Poisoning (`accountId` = 300-char string or containing `/` / `$`)** — Fails `isValidId(accountId)`.
8. **Cross-User Subcollection Write (`userB` writes `/users/userA/accounts/acct1`)** — Fails path ownership + parent gate.
9. **Immutable Field Tamper (`update` mutates `ownerUid` or `createdAt`)** — Fails immutability & `affectedKeys().hasOnly(...)`.
10. **Value Poisoning (`initialCapital: -50000` or string `"100000"`)** — Fails finite positive number constraint.
11. **Unbounded Array Bomb (`watchlists/wl1` with 200 tickers)** — Fails `tickers.size() <= 50`.
12. **Blanket User Scrape (`list` query on `/users`)** — Fails explicit owner check / `allow list: if false`.
