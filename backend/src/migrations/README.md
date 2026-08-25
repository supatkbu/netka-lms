# Reporting database migrations

This directory is the only TypeORM migration source for the reporting database.
`data-source.ts` always sets `synchronize: false` and never runs migrations on
application import.

## Current blocker: baseline not proven

There is no complete, reviewed migration baseline for the existing reporting
schema. The PDPA SQL migration under `src/pdpa/migrations` is a targeted patch,
not evidence of a full baseline. Production preflight therefore fails with
`BASELINE_REQUIRED` until exactly one reviewed `*.baseline.migration.ts`
exists. Feature migrations in this directory do not satisfy that gate.

Before creating the baseline, inventory the live schema read-only, compare it
to every entity, review the generated SQL, take and verify a backup, and rehearse
restore in an isolated environment. Do not mark an empty database migration as
the baseline for an existing database without evidence that the schemas match.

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
