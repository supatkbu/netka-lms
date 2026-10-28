# Reporting database migrations

This directory is the only TypeORM migration source for the reporting database.
`data-source.ts` always sets `synchronize: false` and never runs migrations on
application import.

## Baseline status (resolved 2026-08-25)

`2026082000-full-schema.baseline.migration.ts` is the reviewed baseline —
preflight no longer fails with `BASELINE_REQUIRED`. It still fails with
`PENDING_MIGRATIONS` whenever a newer `*.migration.ts` file exists in this
directory without a matching row in `typeorm_migrations` — see the checklist
below before rebuilding `backend`.

Useful commands (none run automatically):

```text
npm run migration:show
npm run migration:generate -- src/migrations/<timestamp>-<description>.migration.ts
npm run migration:run
npm run migration:revert
```

`migration:run` and `migration:revert` are operator actions and require the
normal backup, review, QC, and release gates.

## Compose ordering gate

`schema-baseline-preflight` runs the read-only production migration preflight
after `reporting-db` is healthy. Both `pdpa-migrate` and `pdpa-retention` require
that one-shot service to complete successfully, so targeted SQL or retention
cannot mutate the reporting database while `BASELINE_REQUIRED` or
`PENDING_MIGRATIONS` is active. Do not remove or weaken those dependencies as a
troubleshooting shortcut.

The real ordering is: `reporting-db` healthy → `schema-baseline-preflight`
completes → `pdpa-migrate` completes → `backend` starts. `backend` also waits
on `reporting-db`/`moodle`/`keycloak`/`minio` being healthy independently.

## Before rebuilding `backend` (or anything that cascades into recreating it,
## e.g. `docker compose up -d --build frontend`)

This gate has caused three separate outages (2026-08-21, 08-25, 08-28) because
a failed preflight leaves `backend`/`frontend` stuck at Docker status
`Created` — not a clean error, not `Running`. Check first, don't discover it
after the fact:

1. **Check for a pending migration**: compare files in this directory against
   the applied rows in `typeorm_migrations` (`docker exec netka-reporting-db
   psql -U lms -d lms_reporting -c "SELECT name FROM typeorm_migrations ORDER
   BY timestamp;"`, read-only). Any `*.migration.ts` file here without a
   matching row will trip `PENDING_MIGRATIONS` and block the build.
2. **If one is pending**, don't force `--build` past it and don't hand-write
   SQL to route around it. Review the migration, then run it with
   `docker compose run --rm --no-deps backend npm run migration:run:prod`
   — `--no-deps` is required, because without it Compose tries to start
   `schema-baseline-preflight` as a dependency first, which fails for the
   same reason the migration is pending in the first place (chicken-and-egg
   deadlock). `migration:run` requires container context (`.secrets/backend.env`,
   the `netka-network` DB connection) — it cannot be run directly on the host.
3. **After any `--build`**, verify with `docker compose ps -a` that `backend`
   and `frontend` actually reached `Up (healthy)` — a successful `docker
   compose build` exit code does not mean the stack came up; a blocked
   dependency leaves them silently `Created`.
4. **If stuck at `Created`**, the fastest recovery is retagging the last
   known-good image back onto the `:local` tag (find it via `docker images -a`,
   it survives as a dangling `<none>:<none>` image after a failed build) and
   `docker compose up -d --no-build`. Confirm which image is actually behind
   the `:local` tag before trusting a migration or rebuild ran against the
   code you think it did.
