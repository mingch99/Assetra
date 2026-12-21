# 0001. Replace Plaid broker import with CSV import

- Status: Accepted
- Date: 2026-12-21

## Context

Plaid was added so users could import the holdings they already own in one click instead of typing them in one by one. It was only ever used against the Plaid sandbox.

The product has since been refocused on the AI side: an agent that explains portfolio health and risk using numbers computed by code, plus an evaluation of that agent. Keeping Plaid has a cost that does not serve that focus:

- **Money and access.** Production access needs an application to Plaid and is paid. For a small project with no paying users, that cost has no return yet.
- **Security liability.** Every connection stores a financial access token. It was encrypted at rest (AES-256-GCM, key in an env var), but key management, rotation and the impact of a leak are still ours to own.
- **Maintenance.** Webhooks, token expiry, failed syncs, and synced holdings that the user cannot edit all add code paths (`SYNCED` checks in the store, API and UI) that have nothing to do with the agent.

## Decision

Remove the Plaid integration entirely. Users add holdings in one of two ways: manual entry (existing form with symbol search) or a CSV file import, implemented in W4 (draft format: `symbol, type, quantity, avg_cost, name?, group?`; validate all rows before writing, write in one transaction).

What was removed:

- 6 API routes under `app/api/broker/*`, 4 files in `lib/broker/`, `lib/api/broker.ts`, `BrokerImportControls`, and the import entry in `AddAssetMenu`.
- Packages `plaid`, `react-plaid-link`, `@types/react-plaid-link`; env vars `PLAID_*` and `BROKER_TOKEN_ENCRYPTION_KEY`.
- Schema (migration `20261221210549_remove_plaid_broker`): the `BrokerConnection` table, `BrokerConnectionStatus` enum, `Asset.connectionId`, `Asset.externalId`, and three indexes.

Schema choices:

- **Keep `Asset.source`, shrink `AssetSource` to `MANUAL`.** CSV import will need a source value. Adding an enum value in Postgres is one `ALTER TYPE ... ADD VALUE`; removing one means recreating the type, so dropping the column now and re-adding it in W4 would be wasted work.
- **Drop `externalId`.** It held Plaid's security id for de-duplicating syncs. CSV rows have no stable external id; duplicates will be detected by `symbol + type` per user.
- **Delete `SYNCED` rows inside the enum transaction.** They were sandbox data. The `DELETE` runs in the same transaction as the type change, so a failed cast rolls back the delete too and the database is never left half-migrated.

## Alternatives considered

- **Keep Plaid, hide the UI.** Rejected: the token storage, env secrets and `SYNCED` code paths would stay, so the security and maintenance cost is unchanged while the feature delivers nothing.
- **Switch to another aggregator (e.g. SnapTrade).** Rejected: same category of cost (approval, pricing, token storage, sync logic) for the same low signal.
- **Manual entry only, no import.** Rejected: entering more than a handful of holdings by hand is a real barrier. Instead, users can add holdings manually or import them from a CSV file, which gives most of the convenience of Plaid with no third party and no stored credentials.

## Consequences

Positive:

- −1,563 / +74 lines across 26 files; 13 fewer npm packages; `npm audit` findings down from 26 to 24.
- No financial credentials stored anywhere; one encryption key and four Plaid secrets gone.
- Every holding is now user-editable, which removes the read-only `SYNCED` branches from the store, API and UI.

Negative:

- Import is no longer one click: users must export a CSV from their broker and upload it. Brokers' export formats differ, so W4 needs clear errors per row.
- Holdings no longer stay in sync automatically; users re-import or edit by hand.

Follow-ups:

- W3: decide whether `AssetType.Cash` stays (it was added for Plaid cash positions and the manual form never offered it).
- W4: add `CSV` to `AssetSource` and implement the import.
- Revisit automatic broker import only if real users ask for it (product phase, checkpoint 7).
