# 0002. Separate preview and production databases

- Status: Accepted
- Date: 2026-12-28

## Context

`npm run build` runs `prisma migrate deploy` before `next build`, so every Vercel build applies pending migrations to whatever `DATABASE_URL` points at. Until now that was the production database in all three Vercel environments (Production, Preview, Development).

That means opening a pull request was enough to change the production schema, before review or merge. The next change drops two columns (`User.debtAmount`, `User.realEstateAmount`). Dropping a column cannot be undone by reverting code, so this had to be fixed first.

## Decision

Use one Neon project with two long-lived branches:

| Where | Neon branch |
|---|---|
| Vercel Production | `production` |
| Vercel Preview and Development | `dev` |
| Local `frontend/.env` | `dev` |
| GitHub Actions daily ETL (`DATABASE_URL` secret) | `production` |

- `dev` is created from `production` with schema **and** data, so a migration is rehearsed against realistic rows, not only empty tables.
- `dev` has no expiration. The Neon Console defaults to deleting a new branch after 1 day.
- The build command stays the same in every environment. Only the variable differs.
- When `dev` drifts (for example a pull request with a migration is abandoned), use **Reset from parent** in Neon. It replaces everything in `dev` and keeps the same connection string.

## Alternatives considered

- **Keep one database and be careful.** Rejected: the risk is triggered by an ordinary `git push`, so it relies on never forgetting.
- **Run `migrate deploy` only in Production builds.** Rejected: previews would run new code against the old schema, and would still read and write production data.
- **One Neon branch per pull request.** Best isolation, but adds an integration and branch cleanup. Not worth it for one developer with one open pull request at a time.
- **Schema-only or anonymized `dev`.** Schema-only cannot show how a migration behaves on real rows. Anonymized data is the better option once there are users other than the author.

## Consequences

Positive:

- A migration runs on `dev` when a pull request is opened, and on `production` only after merge.
- Previews and local development can create, edit and delete data freely.

Negative:

- `dev` holds a copy of production user data (emails, password hashes, session tokens) and uses the same database role and password as `production`. Its connection string must be protected like the production one.
- `dev` is shared by all previews and local work, so two open pull requests with conflicting migrations would affect each other.
- The daily ETL does not write to `dev`, so its market data goes stale until the branch is reset or the scripts are run locally.

Not solved by this decision:

- In a production deploy the migration still runs before the new code goes live. For a short time the old code runs against the new schema, which matters when dropping a column the old code reads.

Revisit when there is a second contributor, several migration pull requests open at once, or real users.
