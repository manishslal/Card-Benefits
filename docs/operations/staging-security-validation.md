# Security batch staging validation draft

Status: preparation only. There is currently no isolated Railway staging environment. Do not deploy the unreviewed working tree, attach production data, or copy production database credentials into staging.

## Local migration validation — December 13, 2026

An independently reproduced fresh PostgreSQL 15 `prisma migrate deploy` failed with P3018 in the existing `20260403042633_add_import_export_tables` migration: it uses SQLite `DATETIME`, which PostgreSQL rejects. A fresh staging database therefore cannot be provisioned from the current migration chain. Do not mark historical migrations applied simply to bypass this failure.

In a separate synthetic upgrade experiment, the previous Prisma schema was created on a disposable PostgreSQL database and the historical migrations were marked applied in that scratch database only. Both new recovery migrations then deployed, a repeat deployment found nothing pending, and a schema diff reported no differences. This checks those migration files against the synthetic schema; it does not validate production migration history, data, or compatibility. Investigate the historical chain and design a verified fresh-install and existing-database migration strategy before staging or production rollout.

The [GitHub-hosted security PostgreSQL matrix](https://github.com/manishslal/Card-Benefits/actions/runs/49208030506) passed in UTC, New York, and Tokyo against disposable databases. It provisions schema using `prisma db push`, so it does not validate the migration chain described above.

## Prerequisites

- Rotate the production PostgreSQL password exposed in public Git history, verify database connectivity and inspect all dependent applications and copied connection strings. The protected 2026-11-04 local archive was restored into isolated PostgreSQL 18; it is a point-in-time backup, not an automated backup policy.
- Confirm the reviewed branch revision and record the existing broad test/lint/type-check baseline; compare staging validation against it and fix any new regressions. A fully passing suite, lint and type-check remain required before production release. Review resource pricing and obtain approval before creating paid recurring services or subscriptions.
- Obtain a domain controlled by the owner and a Resend account with a verified sender. Keep open/click tracking off; put API keys in Railway variables, not Git, logs or chat.
- Determine a verified trusted-edge client-aware rate limit or challenge, origin-bypass prevention and monitoring. Recovery queue saturation is still possible without them; no claim of abuse resistance until exercised.

## Isolated environment

1. Create a new, empty, explicitly named staging environment and disposable PostgreSQL service after checking billing and isolation. Do not duplicate production variables or reference production PostgreSQL. Disable production triggers and any unwanted auto-deploy first.
2. Generate separate high-entropy staging session, cron and recovery-queue secrets. Restrict database/network access. Use only synthetic users and data; do not restore the production archive into a public staging service.
3. Provision the app and separate five-minute dispatcher service from the same reviewed revision. Set the dispatcher service root to `/services/recovery-dispatcher`; verify its resolved `npm start` command, single replica, schedule and absence of web healthchecks or database migrations before starting it. Validate scheduler authorization, heartbeat, backlog metrics and alerts. Follow the service-isolation and no-secret checklist in `recovery-dispatcher.md`.
4. Apply the reviewed Prisma migrations against the disposable staging database and capture sanitized status, migration logs and schema checks. The current production `npm start` includes legacy migration steps; do not assume it is safe for a new environment without auditing and testing those steps.

## Verification and stop conditions

- Independently run the hosted CI tests against their disposable database, then test registration, sign-in, disabled-user access, reset token privacy, reset/deactivation races and cross-account authorization in staging.
- Send a reset email to a controlled mailbox, verify sender, tracking disabled, expiry, single use and delivery; test failure, expired heartbeat and worker restart, and verify no secrets appear in logs.
- Validate client rate limits, direct-origin bypass protection, queue saturation, alerts and support recovery. Verify backups and a restore path before any production migration.
- Stop and fix any QA finding, then ask the independent reviewer to rerun. Do not promote or deploy to production until external prerequisites, security findings and approval are resolved.
