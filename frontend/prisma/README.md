# prisma

Database schema and migrations (PostgreSQL). Schema: [`schema.prisma`](schema.prisma).

```bash
npx prisma migrate deploy        # apply migrations
npx prisma migrate dev --name x  # create a new migration (local DB)
npx prisma studio                # browse data
```

`DATABASE_URL` comes from `frontend/.env` (see [`prisma.config.ts`](../prisma.config.ts)).

---

## Models

### Per-user

| Model | Purpose | Key fields |
|-------|---------|------------|
| `User` | Account | `email`, `passwordHash` |
| `Session` | Login sessions | `token`, `expiresAt` |
| `PasswordResetToken` | Reset flow | `tokenHash`, `expiresAt`, `usedAt` |
| `Asset` | One holding | `symbol`, `type` (Stock / ETF), `quantity`, `avgCost`, `currentPrice`, `source` (MANUAL / CSV), `groupId?` |
| `AssetGroup` | User-defined group | `name` |
| `UserActivity` | Event log | `type` (REGISTER, LOGIN, DASHBOARD_VIEW, ASSET_*) |

Deleting a `User` cascades to everything above; deleting a group only un-groups its assets.

### Shared market data

| Model | Key | Written by |
|-------|-----|-----------|
| `DailyMarketPrice` | `(symbol, date)` | `mle/scripts/sync_prices.py` (Yahoo OHLCV) |
| `MarketFeature` | `(symbol, date)` | `mle/scripts/compute_market_features.py` |
| `SymbolProfile` | `symbol` | `mle/scripts/sync_profiles.py` (Yahoo sector, stocks only) |

`MarketFeature` columns: `ma20`, `return7d`, `return30d`, `returnYtd`, `return1y`, `volatility7d`, `volatility30d`, `volatilityYtd`, `volatility1y`. Definitions in [`mle/README.md`](../../mle/README.md#compute-market-features).

`symbol` matches `Asset.symbol`.

---

## Migrations

| Migration | Change |
|-----------|--------|
| `20260602180000_init` | Users (with cash / debt), sessions, reset tokens, assets, activity |
| `20260714120000_portfolio_redesign` | `ETF` asset type, `realEstateAmount`, `Basket` tables |
| `20260714130000_asset_groups` | Replaces baskets with `AssetGroup` + `Asset.groupId` |
| `20260715120000_daily_market_price` | `DailyMarketPrice` |
| `20260728220000_broker_plaid_sync` | `Cash` asset type, `BrokerConnection`, `Asset.source` / `externalId` / `connectionId` |
| `20260728230000_market_feature` | `MarketFeature` (MA20, 7d / 30d) |
| `20260728240000_market_feature_extended` | YTD / 1Y returns and 7d / YTD / 1Y volatility |
| `20261221210549_remove_plaid_broker` | Drops `BrokerConnection`, `Asset.externalId` / `connectionId`, `SYNCED` source and synced rows ([ADR 0001](../../docs/decisions/0001-replace-plaid-with-csv-import.md)) |
| `20261228042500_remove_debt_real_estate_cash_type` | Drops `User.debtAmount` / `realEstateAmount` and the `Cash` asset type |
| `20261228043000_remove_cash_amount` | Drops `User.cashAmount` |
| `20261228080000_remove_crypto_asset_type` | Drops the `Crypto` asset type ([ADR 0004](../../docs/decisions/0004-stocks-and-etfs-only.md)) |
| `20261228090000_add_csv_asset_source` | Adds the `CSV` source |
| `20261228100000_symbol_profile` | `SymbolProfile` ([ADR 0006](../../docs/decisions/0006-sectors-from-yahoo.md)) |

The Python ETL writes these tables with raw SQL, so renaming a column here requires updating `mle/scripts/` too.
