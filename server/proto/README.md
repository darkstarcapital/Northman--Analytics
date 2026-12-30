# Official Upstox Market Data Feed V3 Protobuf Schema

- **File:** `MarketDataFeedV3.proto`
- **Package:** `com.upstox.marketdatafeederv3udapi.rpc.proto`
- **Upstream Source:** `https://raw.githubusercontent.com/upstox/upstox-nodejs/master/examples/websocket/market_data/v3/MarketDataFeedV3.proto`
- **Verified parity against:** `https://raw.githubusercontent.com/upstox/upstox-python/master/upstox_client/feeder/proto/MarketDataFeedV3.proto`
- **Retrieved:** 2026-12-30

## Notes
- `LTPC.iep` (field `5`) and `LTPC.ctsVwap` (field `6`) use `google.protobuf.DoubleValue` wrappers. Absent optional fields decode as `null`/`undefined` and must never be coerced to `0`.
- Decoded at runtime using `protobufjs` (which bundles `google/protobuf/wrappers.proto`) without manual schema recreation.

## Updating the Schema
When Upstox releases a newer V3 `.proto` revision:
1. Download the updated file from the official Upstox SDK repository (`upstox-nodejs` or `upstox-python`).
2. Replace `server/proto/MarketDataFeedV3.proto`.
3. Update the retrieval date in this README.
4. Run `npx tsx --test server/services/marketData/upstoxFeed.test.ts` to verify wire decoding and optional-field semantics.
