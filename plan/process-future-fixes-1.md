---
goal: Resolve existing findings and build a secure, continuously maintained card-benefits catalog
date_created: 2026-11-02
status: 'In progress'
tags: [security, reliability, testing, deployment]
---

# Introduction

![Status: In progress](https://img.shields.io/badge/status-In%20progress-yellow)

Execute the eight findings in `future-fixes.md`, the security review, and the issuer-catalog program in independently reviewed batches, preserving card data and the deployed service. See `docs/reviews/2026-11-02-security-and-catalog-discovery.md` for evidence and limitations. Each batch ends with independent QA and fixes to any regressions before the next batch. The UI polish branch is the starting point. The user selected PerkHaven as a working name. An initial search found an existing U.S. PERK HAVEN application for unrelated household goods; verify current trademark status and domain availability before public branding or purchase.

## 1. Requirements & Constraints

- **REQ-001**: Address findings 1–8 in `future-fixes.md`; record evidence and closure for each.
- **REQ-002**: Preserve existing user data, benefit usage history, card settings, imports, authentication, and the approved UI workflows.
- **SEC-001**: Never print or commit credentials. Treat any real exposed credential as compromised and revoke or rotate it through its provider; verify replacement service access without revealing its value.
- **SEC-002**: Test ownership checks, period-date boundaries, both toggle directions, concurrency, and disabled-engine/legacy cases on the server.
- **CON-001**: Work locally and in isolated test/staging environments first. Production data repair, credential rotation, history rewrite, and deployment require appropriate access and an explicit rollout step. Do not run destructive reset commands against production.
- **CON-002**: Do not mark a finding complete while its verification or necessary production action remains outstanding. Document external access blockers.
- **GUD-001**: Document exact baseline and compare failures; fix the cause rather than weakening or excluding validation. Justify any unavoidable vulnerability with an owner, mitigation and review date.
- **REQ-003**: Treat issuer terms as sourced, versioned product information; distinguish region, product variant, effective date, eligibility, enrollment, channels, exclusions and uncertainty. Never overwrite prior user usage or represent an unverified claim as confirmed.
- **SEC-003**: Do not collect or persist full PAN, CVV, PIN or bank credentials; inventory and minimize PII in interfaces, imports, logs, exports, backups and monitoring. Determine PCI scope from actual data flows with qualified advice; do not assert compliance based on this plan.
- **SEC-004**: Prioritize confirmed authentication findings and secret investigation before enabling new catalog publishing or ingestion.
- **PAT-001**: Batch gates consist of focused tests, independent review, and a production build where application code changes; fix and retest before progressing.

## Batch order and independent QA gates

Work in the following order. The existing phase/task numbers below remain the authoritative detailed checklist. A batch is complete only after its changes and acceptance tests are reviewed by an independent QA agent; fix every QA finding, run the relevant tests again, and obtain another independent QA pass. Repeat until no findings remain. Never begin the next batch while the current batch has unresolved QA findings. Record tests, reviewer, findings, fixes and re-review evidence. External production actions remain open until verified; document blockers rather than claiming completion.

- **Batch 1 — Immediate access protection — QA complete locally:** Cross-user status/claim access, Argon2id upgrades, and reset-versus-session races implemented. Independent QA findings were fixed and re-reviewed; 20 focused tests, 172 existing auth/security tests, and five real-PostgreSQL concurrency checks passed (including separate time-zone checks and parallel runs). Production build passed. GitHub-hosted workflow execution and live deployment remain unverified.
- **Batch 2 — Credentials and recovery — local QA passed; external gates open:** The local code, independent review, browser tests and isolated PostgreSQL tests passed; on the latest local run 104 authentication-batch tests and the production build passed. QA-discovered cleanup races and dispatcher documentation were fixed and re-reviewed. Live delivery and deployment have not been verified. Do not advance under the user’s QA gate until the verified domain/Resend sender, recovery scheduler, trusted-edge abuse controls, staging backup/migrations, credential validity and rotation, repository history review, and hosted CI checks are resolved. A 2026-11-04 protected local backup was restored successfully in an isolated PostgreSQL 18 instance, but Railway has no managed backup schedule. The current production database password was confirmed present in public Git history and must be rotated. See `docs/operations/recovery-dispatcher.md`.
- **Batch 3 — Remaining security:** Harden sessions, identity and email changes, admin roles and atomic audits, rate limits, mobile sync, spreadsheet handling and privacy controls; add security scanning and cross-user tests (TASK-025–029, TASK-043–044, TASK-046, TASK-048, TASK-050–052).
- **Batch 4 — Benefit correctness:** Enforce server period boundaries, investigate and repair rollover safely, and validate history and idempotence (TASK-005–010).
- **Batch 5 — Deployment and CI:** Verify migrations and backups, move them to a controlled deployment step, and make CI gates truthful (TASK-011–013, TASK-047).
- **Batch 6 — Dependencies and quality:** Remediate advisories and spreadsheet library risk; restore passing unit tests, application/test type checks, lint and builds (TASK-014–020).
- **Batch 7 — Versioned catalog:** Add source-backed, effective-dated product and benefit records with safe migration and preserved history (TASK-030–033).
- **Batch 8 — Issuer update workflows:** Add source monitoring, human review, catalog onboarding and notices with secure ingestion (TASK-034–039).
- **Batch 9 — Operations and release readiness:** Establish recurring ownership and security checks, complete independent staging review and production rollout preparation (TASK-040–041, TASK-021–023).
- **Batch 10 — Complete documentation:** After all implementation batches and their QA gates are complete, update the app identity and references to the user-confirmed name after naming checks, README, user guidance, security/privacy and operations documentation, catalog-maintainer runbooks, testing/deployment instructions, and `future-fixes.md`. Verify commands and links against the final implementation; independently review documentation.

Production credential rotation, access to providers, a real email provider and domain, staging/backup availability, and any live rollout or repository-history rewrite may need the user's access or coordination. Prepare and verify the concrete action before requesting it. Do not silently run destructive operations, disclose secrets, or mark external actions complete without evidence.

## 2. Implementation Steps

### Implementation Phase 1

- GOAL-001: Establish safe baselines and contain possible credential exposure (finding 6; foundation for all others).

| Task | Description | Completed | Date |
|------|-------------|-----------|------|
| TASK-001 | Record current branch, `npm test`, `npm run type-check`, `npm run lint`, `npm run build`, production-only and full `npm audit` summaries in a private or redacted QA record. Do not include environment variable values. | | |
| TASK-002 | Privately inspect tracked `.env.local.migration` and `.env.migration.backup`, Git history and deployment inputs for actual credentials; distinguish placeholders from real values. Inventory affected services without printing secrets. | | |
| TASK-003 | For any real exposed values, rotate or revoke at the provider, update Railway secrets and dependent clients safely, and verify connectivity. Remove sensitive files from tracking, add precise ignore rules and deployment exclusions, and test secret scanning. Assess whether history rewrite is necessary and coordinate it separately. | | |
| TASK-004 | QA: verify no sensitive files are tracked or packaged, scanning catches a synthetic secret, replacement credentials work if rotated, and the app starts in staging. | | |

### Implementation Phase 2

- GOAL-002: Make benefit eligibility accurate at the server boundary (finding 8). Depends on TASK-001; independent of dependency upgrades.

| Task | Description | Completed | Date |
|------|-------------|-----------|------|
| TASK-005 | In `src/app/api/benefits/[id]/toggle-used/route.ts`, validate actual period start/end and status on the server using the existing date semantics in `src/lib/benefit-availability.ts`. Proposed policy: ordinary mark-used and Undo apply only within the current period; historical edits remain unsupported, legacy null periods retain documented behavior, and feature-flag-off behavior remains compatible. Confirm exact inclusive/exclusive boundaries against period generation and UI tests before implementation. | | |
| TASK-006 | Add endpoint regression tests in `src/app/api/benefits/[id]/toggle-used/__tests__/route.test.ts` for expired and future rows still marked ACTIVE, exact boundary instants, ownership, legacy rows, disabled engine, both toggle directions, and racing transitions. Ensure validation and write cannot cross a boundary unnoticed. | | |
| TASK-007 | QA: verify real endpoint responses and UI feedback/Undo with a test database and fixed clock; no historical usage is changed by rejected requests. | | |

### Implementation Phase 3

- GOAL-003: Restore dependable benefit rollover without losing history (finding 7). Depends on Phase 2 policy and isolated database setup.

| Task | Description | Completed | Date |
|------|-------------|-----------|------|
| TASK-008 | Inspect Railway scheduler configuration and logs without triggering jobs; trace `src/app/api/cron/reset-benefits/route.ts`, period generation, timezone, idempotence, retries, and concurrent runs. Produce redacted read-only counts of stale and missing periods; determine actual cause before choosing a repair. | | |
| TASK-009 | Fix the verified scheduler or rollover defects and add tests for missed multiple periods, month/year boundaries, timezones, duplicate/concurrent runs, deactivated benefits and retained usage history. Ensure scheduler calls are authenticated and monitored. | | |
| TASK-010 | Build a read-only dry-run and a bounded, idempotent repair procedure showing proposed record counts and changes. Exercise on a restored staging copy, verify a restorable backup and rollback, then execute in production only as an explicit controlled rollout. Verify Today and history afterward. | | |

### Implementation Phase 4

- GOAL-004: Make deployment migrations predictable and safe (finding 5). Depends on Phase 1 credential verification; coordinate with Phase 3 data work.

| Task | Description | Completed | Date |
|------|-------------|-----------|------|
| TASK-011 | Compare `prisma/migrations` checksums and migration status against a staging copy and the production database using read-only inspection. Review `scripts/migrate-master-benefits.js` for effects and idempotency. Do not force-resolve a migration based solely on its name. | | |
| TASK-012 | Once database state is understood, replace the `package.json` startup chain with a controlled Railway pre-deploy migration step in `railway.json` (or an equivalent single-run job); remove suppressed errors and move any required one-time data migration to a separately audited, idempotent step. Keep dependencies needed by the pre-deploy command in the image. | | |
| TASK-013 | QA on a production-like staging copy: fresh deployment, existing database, failed migration, restart and two replicas; validate health checks, backup/restore, migration logs and rollback. Document that schema rollback may require a forward fix and is not equivalent to rolling back application code. | | |

### Implementation Phase 5

- GOAL-005: Remove or mitigate dependency vulnerabilities without breaking deployment or imports (finding 1). Re-baseline after each change.

| Task | Description | Completed | Date |
|------|-------------|-----------|------|
| TASK-014 | Triage current `npm audit` findings by package path, reachable production use, advisory and fixed version. Upgrade Next.js and compatible related packages within a tested supported version; update PostCSS and image dependencies. Review whether `shadcn` is needed at runtime and move/remove only after verifying usage and builds. | | |
| TASK-015 | Resolve the `xlsx` advisory by evaluating an independently supported patched distribution or replacement, including provenance, license, supported formats and import compatibility; test malicious, large, invalid and representative spreadsheets. Do not use a forced audit fix as a substitute for review. | | |
| TASK-016 | QA clean installation using Railway's production install/build behavior, import/export and image processing, focused UI tests, full build, and re-run production and full audits. Resolve all actionable advisories; document any residual risk and mitigation explicitly. | | |

### Implementation Phase 6

- GOAL-006: Restore trustworthy automated checks (findings 2–4). Update configuration after dependency versions settle in Phase 5; repair failures incrementally.

| Task | Description | Completed | Date |
|------|-------------|-----------|------|
| TASK-017 | Fix Vitest browser/Testing Library setup and dependencies as needed in `vitest.config.ts` and test setup; fix stale middleware/import assertions and Prisma mocks against actual contracts. Re-enable currently excluded automated component or integration suites only once their proper environment is established; preserve intentional manual/E2E separation. | | |
| TASK-018 | Split application and test TypeScript projects as needed while keeping both checked by `npm run type-check`; fix diagnostics in source and tests. Preserve strict application validation and cover generated Next types; avoid blanket suppression. | | |
| TASK-019 | Align `eslint-config-next` to the chosen Next.js version, migrate `.eslintrc.json` and `package.json` lint command to a working supported configuration, fix lint findings, and re-enable a build or CI lint gate after it passes. | | |
| TASK-020 | QA: clean install, `npm test`, both application and test type-checks, `npm run lint`, `npm run build`, and applicable Playwright suites pass. Reconcile pre-existing skips and excluded suites with a documented owner and reason; no new silent exclusions. | | |

### Implementation Phase 7

- GOAL-007: Close newly discovered authentication and data-protection gaps. Begin after Phase 1; prioritize HIGH-01 through HIGH-06, including the cross-user disclosure and potential reset-link logging, before other feature work.

| Task | Description | Completed | Date |
|------|-------------|-----------|------|
| TASK-024 | Fix password-reset session revocation and one-time atomic consumption of hashed reset tokens; safely migrate/revoke existing tokens. Enforce `User.isActive` at login, session validation and relevant API/server-action entry points; revoke sessions on deactivation. Add concurrent reset, expiry, disabled-user and already-issued-session tests. | | |
| TASK-025 | Trace refresh-token usage and unify it with revocable HttpOnly secure cookie sessions; validate database session and active user, rotate sessions safely, remove localStorage bearer tokens, and test logout/revocation/replay. Eliminate token fragments from logs and replace reusable stored session tokens with an appropriate keyed hash or opaque identifier; plan migration and session invalidation. | | |
| TASK-026 | Replace per-process auth limits with shared atomic limits for account and trusted-client dimensions across login, signup, forgot/reset and other sensitive endpoints. Prevent attacker-driven permanent lockouts; test two instances, restart, proxy spoofing and fail-safe behavior. | | |
| TASK-027 | Inventory sensitive data and flows across forms, imports, exports, browser storage, API responses, logs, backups and providers; reject unnecessary payment card secrets; define encryption in transit and at rest, keys and rotation, least-privilege admin/database access, retention and deletion, backup restoration and incident response. Verify actual Railway and database settings. Evaluate OWASP ASVS 5.0 controls and applicable PCI DSS scope with a qualified assessor. | | |
| TASK-028 | Trace all export entry points, mitigate spreadsheet formula injection using format-appropriate handling, test delimiters, control characters, supported spreadsheet apps and numeric values; bound uploads by compressed and expanded size, rows, time and memory. Verify the apparently incomplete import action and fix or retire it with no false success. | | |
| TASK-029 | Add SAST, secret scanning including history where authorized, dependency audit, dependency update monitoring, security regression tests and a documented triage process. Run a staging-only authenticated dynamic scan and cross-account authorization tests; independently review security-critical fixes. Resolve high findings before catalog ingestion is enabled. | | |
| TASK-042 | Fix cross-user benefit-status disclosure in `src/app/api/benefits/[id]/status/route.ts`: scope benefit/card and all usage queries to authenticated ownership, conceal non-owned IDs consistently, and add two-user integration tests for matching/mismatching identifiers and claim notes. Audit every route and server action for equivalent object-level authorization gaps. | | |
| TASK-043 | Require recent reauthentication and one-time new-address verification before changing account email; retain old address until confirmed, notify old address, invalidate other sessions and correct verification state. Test replay, expiry, duplicate addresses, concurrent requests and stolen-session scenarios. | | |
| TASK-044 | Define and enforce ADMIN/SUPER_ADMIN privilege hierarchy consistently in both user-management routes, restrict privileged changes, prevent loss of the final super-admin, require reauthentication and retain immutable audit evidence; add role-matrix and concurrency tests. | | |
| TASK-045 | Verify the actual deployed artifact and email-provider runtime configuration. An unset Railway `EMAIL_PROVIDER` currently selects mock in local main, which logs reset links; investigate log access and possible exposure without printing tokens, revoke outstanding reset tokens if appropriate, fail closed for missing/invalid production email provider, remove reset-link logging and configure a real provider. Fix the recovery URL/page and verify with a controlled staging account before production rollout. | | |
| TASK-046 | Harden mobile sync with request and batch bounds, per-user quotas, idempotency, shared usage/domain authorization and validation, sanitized errors and ledger consistency; verify offline queue reachability and isolate/clear account-specific browser data. Add retry, abuse and cross-user tests. | | |
| TASK-047 | Audit active GitHub workflows, environments and branch protection. Remove suppressed audit/lint/test/deploy failures, replace false backup messages with verified backups, align Node versions, pin third-party actions, constrain token permissions and remove unsafe remote installer execution. Verify gates by injecting failures in a safe test workflow. | | |
| TASK-048 | Review middleware route classification for deny-by-default and use defense-in-depth authorization in each handler. Verify actual edge security headers, TLS, rate limits, public health output, log retention and backup protection on Railway; record verified evidence without exposing secrets. | | |
| TASK-049 | Fix `src/features/auth/lib/password.ts` to use the package Argon2id constant; maintain verification of legacy Argon2d hashes, rehash after successful authentication, and test both encoded variants. Benchmark work factors and denial-of-service limits. | | |
| TASK-050 | Unify password policy across registration, reset and change; mitigate account enumeration in registration, login and recovery with consistent responses, dummy hash verification and shared throttling. Test account-existence responses and timing without logging credentials. | | |
| TASK-051 | Make privileged role changes and their audit record transactional; correct card reorder atomicity and audit writes, test forced audit failures and retries, and plan a durable tamper-resistant audit sink. | | |
| TASK-052 | Test `/api/auth/user` identity propagation and correct public-route classification or authentication at the endpoint. Add two-user tests for card, benefit, onboarding, calendar, lounges and representative server actions, including forged identity headers and disabled accounts. | | |

### Implementation Phase 8

- GOAL-008: Build a source-backed catalog foundation preserving historic accuracy. Depends on verified backup and controlled migration workflow in Phase 4 and security gate TASK-029; coordinate benefit lifecycle with Phase 3.

| Task | Description | Completed | Date |
|------|-------------|-----------|------|
| TASK-030 | Define stable issuer/card/benefit identities separate from mutable display names; model country, currency, card variant, issuer and eligibility cohort. Introduce immutable draft/published card and benefit revisions with effective-from/effective-to, observed-at, verified-at, status and supersedes links. Preserve historical terms and identify unknown effective dates explicitly. | | |
| TASK-031 | Model source registry and evidence: authoritative URL, issuer/publisher, jurisdiction, fetch time, content hash, permission-aware excerpt or reference, verification time, source conflicts and reviewer. Model structured enrollment, cap, cadence/reset, eligible merchants, channels, exclusions, bundles, processing constraints and free-text conditions with citations. Allow unknown/not-applicable, not a false universal eligibility verdict. | | |
| TASK-032 | Design and test a staged expand/backfill/dual-read/cutover migration from `MasterCard`, `MasterBenefit`, `UserBenefit` and ledger records. Pin each benefit period to its applicable published revision or immutable snapshot. Preserve overrides and used history, avoid name-based identity, and preview idempotent reconciliation for existing wallets. | | |
| TASK-033 | Test additions, retirements, rename/replacement, no known effective date, conflicting sources, region/variant differences, retroactive announcements, concurrent publish, amount/cadence change mid-period, duplicate identities, pre-existing custom benefits, user overrides and rollback without rewriting prior usage. | | |

### Implementation Phase 9

- GOAL-009: Create a secure discovery, review and new-card onboarding workflow. Depends on Phase 8 and TASK-029.

| Task | Description | Completed | Date |
|------|-------------|-----------|------|
| TASK-034 | Build an allowlisted official issuer-source registry. Prefer issuer APIs, feeds and notices where available and permitted; otherwise use compliant low-rate conditional fetches, respecting terms, robots, copyright and licensing. Track last successful check, fetch failures, source availability and page changes. No access to user accounts or bypassing issuer authentication. | | |
| TASK-035 | Run scheduled change detection for registered sources with a daily initial target, per-source backoff, deduplication, retry and missed-run alerts; perform a manual full review at least quarterly, or sooner when an issuer announces a material change. Configure ownership and escalation for stale/failed sources. Do not claim a schedule guarantees immediate discovery. | | |
| TASK-036 | Build a review queue: observations and third-party/user tips become untrusted leads; compare captured source versions, extract proposed changes with deterministic tooling or a bounded optional model, display exact supporting source and diffs, identify affected card variants and users, flag conflicts and effective-date uncertainty, and require authorized human approval before publication. Treat retrieved text as untrusted instructions. | | |
| TASK-037 | Build separate, admin-only catalog onboarding from vetted sources or a versioned template: validate card identity, region, currencies, dates, benefits, evidence and duplicates; dry-run, preview counts, review, publish idempotently and audit. Do not reuse personal-wallet import as a catalog importer. Limit fetch origins and redirects; block internal/private networks, re-resolve DNS, cap size/time and protect against SSRF. | | |
| TASK-038 | For approved revisions, preview impacts and reconcile current/future user periods without altering history; show relevant users concise change notices, verified date, issuer source and material exclusions. Route uncertain or unavailable terms for review, not as definitive eligibility or automatic account updates. Make alerts opt-in and suppress duplicates. | | |
| TASK-039 | QA with synthetic issuer fixtures: changed/no-change pages, redirects and SSRF, hostile prompt text, fetch failures, stale alerts, duplicate/replayed jobs, conflicting sources, unpublished drafts, role access, audit trail, staged publish and rollback, new card onboarding, user notifications and version/history correctness. | | |

### Implementation Phase 10

- GOAL-010: Operationalize source quality and security as recurring workflows. Depends on Phases 7–9.

| Task | Description | Completed | Date |
|------|-------------|-----------|------|
| TASK-040 | Provide reviewer runbooks and an ownership rota for source failures, unreviewed high-impact changes, new-card requests, triage, evidence retention, source licensing, disclosure, corrections and emergency rollback. Measure source coverage, freshness, review time, failures, conflict backlog and correction latency. | | |
| TASK-041 | Add scheduled access review, vulnerability triage, credential/key rotation, backup restore drills, incident response exercises and security regression checks. Document alert ownership and retention, and perform independent release review. | | |

### Implementation Phase 11

- GOAL-011: Finish end-to-end verification and rollout after all preceding phases.

| Task | Description | Completed | Date |
|------|-------------|-----------|------|
| TASK-021 | Independently review diffs for security, data integrity and regression risk. In staging, verify login, dashboard, deadline/mark-used/Undo, card management, spreadsheet import, rollover, two-replica deployment and health check. | | |
| TASK-022 | Prepare a concrete rollout with backup verification, migration/data repair order, monitoring, rollback and post-release checks. Execute production steps only with required access and authorization; record observed results. | | |
| TASK-023 | Update `future-fixes.md` with evidence for all eight findings, leaving any unresolved external prerequisite explicitly open. | | |

## 3. Alternatives

- **ALT-001**: Run `npm audit fix --force` across the lockfile. Rejected because it may introduce breaking upgrades without addressing reachability or import compatibility.
- **ALT-002**: Run database rollover or migration repairs directly on production. Rejected because data state and rollback have not yet been verified.
- **ALT-003**: Suppress TypeScript, lint or test failures. Rejected because it would hide defects rather than restore a trustworthy gate.

## 4. Dependencies

- **DEP-001**: Access to provider and Railway secret settings is needed only if actual exposed credentials require rotation or a production scheduler/deployment change.
- **DEP-002**: A disposable PostgreSQL database and a sanitized staging copy or representative fixture set are required for data and migration verification.
- **DEP-003**: Spreadsheet compatibility depends on existing import format and representative user files; use non-sensitive fixtures.
- **DEP-004**: History rewrite, if justified, requires coordination of clones and affected collaborators.

## 5. Files

- **FILE-001**: `future-fixes.md`, `package.json`, `package-lock.json`, `railway.json`, `next.config.js`, `railpack.json`.
- **FILE-002**: `.env.local.migration`, `.env.migration.backup`, `.gitignore` and deployment exclusions; do not reproduce sensitive content.
- **FILE-003**: `src/app/api/benefits/[id]/toggle-used/route.ts`, its tests, `src/lib/benefit-availability.ts`, `src/app/api/cron/reset-benefits/route.ts`, `src/lib/benefit-engine/`, cron tests.
- **FILE-004**: `prisma/migrations/`, `scripts/migrate-master-benefits.js`, migration and rollover scripts as required.
- **FILE-005**: `vitest.config.ts`, `src/__tests__/setup.ts`, `tsconfig*.json`, `.eslintrc.json`, test suites and importer implementation identified during triage.

## 6. Testing

- **TEST-001**: Record focused regression tests and independent QA per phase; use fixed clocks and disposable databases for period boundaries and concurrency.
- **TEST-002**: Validate clean installation, production build, lint, app/test type-checking, full unit suite and applicable browser tests without lowering test coverage through hidden exclusions.
- **TEST-003**: Validate scheduler authentication/idempotence, safe migration failure, restored backup, two replicas and representative imports in staging.
- **TEST-004**: Re-run npm audits and secret checks after remediation; verify actual production behavior after authorized rollout.

## 7. Risks & Assumptions

- **RISK-001**: Tracked configuration filenames alone do not prove live secrets are exposed; private investigation is required. Rotation or history rewrite can require service coordination.
- **RISK-002**: Rollover repair and migrations can affect historical financial data. An isolated dry-run and verified recovery path are mandatory.
- **RISK-003**: Audit counts and fixes change over time; npm may report vulnerabilities in build tooling or transitive packages without proving exploitability.
- **RISK-004**: Spreadsheet replacement may alter supported formats; retain representative compatibility tests and explicit fallback decisions.
- **ASSUMPTION-001**: The current UI branch and its prior QA results form the starting baseline, and work will remain in batches.
- **ASSUMPTION-002**: Proposed server policy permits Undo only during the current period; surface any contrary product requirement before changing historical behavior.

## 8. Related Specifications / Further Reading

- `future-fixes.md`; `docs/plans/2026-11-01-ui-ux-polish-plan.md`; `tests/ui-polish/batch3-QA.md`; `docs/reviews/2026-11-02-security-and-catalog-discovery.md`.
- [Railway pre-deploy commands](https://docs.railway.com/deployments/pre-deploy-command)
- [GitHub: removing sensitive data](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository)
- [SheetJS installation and npm registry note](https://docs.sheetjs.com/docs/getting-started/installation/frameworks/)

- [OWASP ASVS 5.0](https://asvs.owasp.org/) and [OWASP CSV injection](https://owasp.org/www-community/attacks/CSV_Injection).
- [Amex U.S. digital entertainment terms](https://global.americanexpress.com/card-benefits/detail/digital-entertainment/platinum/?linknav=creditintel-contextual-benefits); [Amex U.K. Platinum wellness terms](https://www.americanexpress.com/en-gb/benefits/dining-and-lifestyle/the-platinum-card/wellness/).
- [PCI SSC: protecting cardholder data](https://www.pcisecuritystandards.org/faqs/does-pci-dss-allow-faxing-of-payment-card-numbers/).
