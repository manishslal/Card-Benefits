# Security review and issuer-catalog discovery

Date: 2026-11-02. Scope: read-only review of authentication, authorization, session, schema, benefit rollover, import/export and deployment paths; repository-wide pattern search for selected dangerous sinks; dependency audit; independent reviewer findings checked against source. This is a targeted review, not exhaustive line-by-line verification, penetration test, secret-history scan, production-configuration inspection, or certification. No production data or credentials were changed. Findings below separate observed behavior from impact that depends on reachability or deployment configuration.

## Security findings summary

| Severity | Count | Meaning |
| --- | ---: | --- |
| Critical | 0 | No confirmed critical source-code issue in the reviewed paths; npm separately reports critical dependency advisories. |
| High | 6 | Four observed weaknesses plus two whose impact depends on deployment configuration or intended role boundaries. |
| Medium | 10 | Important defense or potentially exploitable issues, subject to stated conditions. |
| Low | 0 | No separately classified finding. |
| Unverified risk / correctness | 3 | Needs reachability or production confirmation, or is a non-security reliability defect. |

Counts refer to findings below, not the number of npm advisories. Confidence refers to source-code observation, not to whether an attacker has exploited it.

## Authentication and account access

### HIGH-01 — Resetting a password does not revoke existing sessions

**Confidence:** High. `src/app/api/auth/reset-password/route.ts:122` updates the password and clears the reset token but does not revoke the user's session records. A party already holding a valid session may remain signed in after a password reset intended to recover the account. The reset token is stored raw (`prisma/schema.prisma:100`, `src/app/api/auth/forgot-password/route.ts:126`) and its read and consume are separate operations.

**Proposed patch for review:** Replace the single user update with a transaction that conditionally consumes an unexpired *hashed* reset token exactly once, updates the password, clears the token, and invalidates every active session for that user. On concurrent consumption or expiry return a generic failure. Roll out a safe migration/transition for existing reset tokens; verify existing and future sessions cannot survive a successful reset and reuse fails. Hashing and conditional consumption need suitable database constraints and error handling.

### HIGH-02 — Disabled accounts can still pass normal authentication checks

**Confidence:** High for reviewed login/middleware paths. The `User.isActive` flag exists (`prisma/schema.prisma:98`), but login fetches no active flag (`src/features/auth/lib/server.ts:241`) and middleware's `userExists` checks existence only (`src/features/auth/lib/server.ts:221`, `src/middleware.ts:199`). A disabled user with valid credentials or an existing session can therefore continue through those paths.

**Proposed patch for review:** Select and require `isActive` in login and session validation, returning the same generic login error as for invalid credentials; atomically revoke active sessions when an administrator disables an account. Add tests for disabled login, already-issued cookies, reactivation, and enforcement across API routes and server actions.

### MED-01 — Conflicting refresh-token flow and bearer-token exposure

**Confidence:** High for code behavior, medium for security impact. `src/app/api/auth/refresh-token/route.ts:49` verifies a signature and issues a new token without checking revocation or active user state. `src/features/auth/hooks/useSessionRefresh.ts:132` stores a returned token in localStorage. The reviewed middleware also requires a registered database session, so a full protected-route authorization bypass has **not** been established. Determine whether this flow is used and unify it with the cookie/session model, checking revocation and rotation, without exposing bearer tokens to JavaScript.

### MED-02 — Password-guessing limits are process-local

**Confidence:** High for reviewed login path. `src/app/api/auth/login/route.ts:43` constructs an in-memory limiter; `railway.json` configures two replicas, so counters are not shared and reset at restart. Other auth endpoints require a complete coverage review. Use an atomic shared limiter for login, reset and other sensitive routes, with trusted-proxy configuration and both account and client dimensions; test multi-replica behavior and avoid account-lockout abuse.

### MED-03 — Sensitive session material and authentication logs

**Confidence:** High. `prisma/schema.prisma:120` stores reusable session tokens, and `src/middleware.ts:119` and `:194` log token fragments. Database or log access increases exposure, though the observed fragments are not shown to be complete usable tokens. Replace stored tokens with keyed hashes or a secure session identifier scheme, stop logging token material, apply limited-access/retention policies, and migrate/revoke legacy sessions safely.

### HIGH-03 — Benefit status lacks an ownership check

**Confidence:** High. `src/app/api/benefits/[id]/status/route.ts:30` requires a signed-in user but fetches the benefit by ID and checks only that the supplied card ID matches (`:57–84`); it does not check that either belongs to that user. With both identifiers, a different signed-in user can obtain benefit amounts and claim notes. Middleware authentication is present and the identifiers are not trivially enumerable, but identifiers are not access controls.

**Proposed patch for review:** Query the benefit through its owning user/card relation, scope usage queries to that user, and return a consistent 404 for non-owned objects. Add integration tests with two users covering both correct and mismatched identifiers and every returned claim.

### HIGH-04 — Recovery email can be changed by an existing session without reauthentication

**Confidence:** High. `src/app/api/user/profile/route.ts:294–329` immediately updates the login/recovery address without fresh authentication, new-address verification or resetting the prior `emailVerified` flag. A stolen valid session could redirect recovery and make access persistent. This is not an unauthenticated entry point.

**Proposed patch for review:** Require recent password/MFA reauthentication, create a short-lived hashed single-use confirmation bound to the proposed new address, retain the old address until confirmed, notify the old address, invalidate other sessions and handle verification state consistently. Test stolen-session, pending/expired/reused confirmation, duplicate email and concurrent changes.

### HIGH-05 — Administrator role hierarchy is not enforced

**Confidence:** High for code behavior; severity conditional on intended distinction between `ADMIN` and `SUPER_ADMIN`. `src/features/admin/middleware/auth.ts:101` accepts both roles equally; `src/app/api/admin/users/[id]/role/route.ts:109–143` lets an ADMIN set SUPER_ADMIN or change a superior, and the general user update endpoint (`src/app/api/admin/users/[id]/route.ts:148–204`) also changes roles without the other route's self-demotion check. This requires a privileged account; it is not an unauthenticated escalation.

**Proposed patch for review:** Define role hierarchy, centralize authorization for all role/account changes, reserve super-admin assignment and modification to a suitably protected role, prevent removal of the last super-admin, and enforce recent reauthentication and an auditable approval path. Test both endpoints, self/peer changes and concurrent last-admin protection.

### HIGH-06 — Unconfigured production email may log live reset links

**Confidence:** High for source and current Railway variable metadata; medium for deployed-code applicability. `src/shared/lib/email/factory.ts:18` defaults an unset or unknown provider to mock; `src/shared/lib/email/providers/MockEmailProvider.ts:45` logs the complete password-reset link. A read-only check of the Railway production service on 2026-11-02 found `EMAIL_PROVIDER` unset. The current local `main` contains this behavior; the actual deployed build revision could not be established from available deployment metadata, so live behavior is not confirmed. Anyone with access to such logs while tokens are valid could use those links. `NEXT_PUBLIC_APP_URL` was also unset and the code falls back to localhost.

**Proposed patch for review:** Fail closed in production for missing/unknown provider, remove logging of links/tokens and restrict log access; configure and verify a real provider and public URL. Inspect deployed artifact/version and relevant log access without printing tokens, revoke outstanding reset tokens and assess exposure if the vulnerable path ran. Exercise recovery only with a controlled staging account.

### MED-05 — Unbounded mobile sync bypasses normal usage validation

**Confidence:** High. `src/app/api/mobile/sync/route.ts:92–151` accepts any-length `queueItems`, executes database work per item, directly writes usage without the ordinary endpoint's validation/idempotency and returns raw item error messages. The reviewed ownership check prevents a straightforward cross-user write; authenticated abuse can still exhaust resources or create duplicate/invalid own usage. Bound body and batch sizes, enforce shared domain validation, per-user rate limits and idempotency, and return sanitized errors. Test retries, dates, invalid/negative amounts, partial failure and ownership.

### MED-06 — CI reports passing despite security and quality failures

**Confidence:** High for the repository workflows; actual GitHub branch protection and workflow activation are unverified. `.github/workflows/ci.yml:35–37,93–95,109–113` makes lint and audit non-blocking and its aggregate result ignores security. `.github/workflows/phase2b-ci-cd.yml:61–74,155–204` suppresses test/type/lint/audit failures; its purported backup does not create a dump and its production deployment command ignores failures. CI uses Node 18 in places while `package.json` requires Node 24. Verify active workflows and branch protections, remove false-success paths, require real backup verification, pin actions and least-privilege permissions, and align runtime versions. Do not assume a specific workflow actually deployed production.

### MED-07 — Password hashing uses a different Argon2 variant than intended

**Confidence:** High. `src/features/auth/lib/password.ts:31–36` sets `type: 0` and labels it Argon2id, while the installed `argon2` package identifies `0` as Argon2d and `2` as Argon2id. Passwords are still salted and memory-hard hashed; this is not plaintext storage or evidence of compromise. OWASP recommends [Argon2id](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html). Use the package's `argon2id` constant for new hashes and transparently rehash legacy Argon2d hashes after successful login, preserving compatibility; test encoded algorithms and both login paths.

### MED-08 — Account enumeration

**Confidence:** High for observable code behavior; practical abuse depends on upstream controls. `src/app/api/auth/signup/route.ts:157–165` explicitly distinguishes registered email addresses; `src/app/api/auth/login/route.ts:141–154` returns before password verification for nonexistent accounts, producing a potential timing difference. Adopt a consistent non-enumerating signup/recovery design, verify against a dummy password hash on nonexistent-account login, and enforce distributed rate limits while respecting operational usability.

### MED-09 — Inconsistent password policy on reset

**Confidence:** High. Signup checks 12 characters and a special character (`src/features/auth/lib/password.ts:44–77`); reset uses a different validator with an eight-character minimum and no special-character requirement (`src/shared/lib/validators/passwordValidator.ts:22–42`). An existing account can therefore reset to a password that signup would reject. Unify policies across signup, reset and password changes using current guidance, block compromised/common passwords where feasible, and avoid assuming composition rules alone create strength.

### MED-10 — Privileged changes and audit logging are not atomic

**Confidence:** High. The role update in `src/app/api/admin/users/[id]/role/route.ts:138–155` is committed before a separate audit write; if logging fails the API reports an error but the role change remains, and a retry can return early because the role already matches. `src/app/api/admin/cards/reorder/route.ts:109–136` similarly uses parallel updates rather than the transaction its comment claims. Use a transaction for each privileged mutation and its durable audit record, consider an outbox for external logs, and test forced failures and retries.

## File handling and data integrity

### MED-04 — CSV output does not neutralize formulas

**Confidence:** High for the formatter; medium for user-facing reachability. `src/features/import-export/lib/csv-formatter.ts:40` escapes CSV syntax but permits spreadsheet formula prefixes in user-controlled text; `src/features/import-export/lib/exporter.ts` calls the formatter. A spreadsheet program may interpret an exported value as a formula when opened. Trace the production export entry points and protect every reachable spreadsheet-oriented export, preserving numbers and round-trip semantics. Test dangerous prefixes, delimiters, quotes, control characters and supported spreadsheet applications; [OWASP notes that no CSV mitigation is universal](https://owasp.org/www-community/attacks/CSV_Injection).

### RISK-01 — Upload resource limits need verification

**Confidence:** Medium. The import action has a compressed upload size limit, but decompressed XLSX size, row count, parser resource limits and execution isolation were not established. Assess zip expansion, workbook/row limits, parser timeout/isolation and actual route reachability while resolving the known vulnerable `xlsx` dependency. Use synthetic fixtures in isolated tests.

### RISK-02 — Import action may report success without importing rows

**Confidence:** High for the inspected action, low for current user-facing reachability. `src/features/import-export/actions/import.ts:178` parses rows without persisting them; validation around `:255` uses an empty row collection, and commit around `:479` can read zero records. References were found in tests, but active UI reachability was not established. Trace routes and either repair with end-to-end persistence/validation tests or explicitly retire the dormant workflow; never silently report a successful import of zero intended records.

### RISK-03 — Rollover backlogs and stale status

**Confidence:** High for the inspected code; production impact unverified. `src/app/api/cron/reset-benefits/route.ts:173` fetches in pages but accumulates all rows in memory; `:305` skips one-time, inactive-card and deactivated-master rows before marking them expired. Investigate intended semantics and production scheduler state; process bounded batches with idempotence and explicit handling of expired non-rollover rows. Verify history, concurrency and recovery.

## Dependency, secret and data-scope notes

- `npm audit --omit=dev` on 2026-11-02 reported 27 affected packages: 2 critical, 15 high, 8 moderate, 2 low. This is dependency-advisory metadata, not proof that all paths are reachable or exploited. `xlsx` reports no npm automatic fix. The full audit, including development dependencies, reported 48 affected packages: 2 critical, 16 high, 28 moderate and 2 low. Re-run audits during implementation; counts change.
- Tracked `.env.local.migration` and `.env.migration.backup` are known; the GitHub repository is public, and a private presence-only check found nonempty database and session-secret values that do not look like obvious placeholders. On 2026-11-04 a confidential comparison confirmed the database password in the tracked backup matches the current Railway PostgreSQL password and the app connection; Railway also exposes a public connection variable. No secret was displayed. Rotate urgently using Railway’s supported regeneration workflow after coordinating application connections. Railway reported no managed backups. On 2026-11-04 a permission-restricted local archive was created and successfully restored to an isolated PostgreSQL 18 test database; this is a point-in-time backup and not an automated backup policy. The session secret and other historical credentials still require private validity checks. Inspect without printing values, rotate any real exposed secrets, and coordinate cleanup.
- Schema inspection shows emails, password hashes, names, sessions, IP/user-agent data, card product/renewal/fee metadata and benefit usage. `UserCard` has no obvious full payment card number or CVV fields. This is not proof that imports, logs, backups, or other storage never contain them. Inventory and minimize all flows before determining PCI scope; do not collect full PAN, CVV, PIN or bank credentials for this benefit tracker.
- Database encryption, TLS, Railway access controls, backup/restore, retention, edge headers, log access and production alerts were not verified. Only the presence/classification of the two email-related Railway variables above was checked; no values were printed. Do not claim PCI DSS or any other compliance from this review.
- Automated specialized SAST/secret scanners were unavailable in this environment; selected repository-wide searches and manual tracing are not equivalent to a comprehensive scan. Add authenticated static, dependency and secret scanning and targeted dynamic tests to the plan.

## Catalog discovery and issuer examples

`prisma/schema.prisma` models mutable `MasterCard` and `MasterBenefit` records, while `UserBenefit` copies benefit fields for individual periods. They do not provide an explicit, effective-dated source-backed revision history with jurisdiction, eligibility conditions and evidence. `src/lib/benefit-engine/generate-benefits.ts` creates user periods from catalog data, so changing catalog entries requires careful reconciliation and historical snapshots. Existing admin CRUD/audit is a starting point; user wallet import requires existing master cards and is not a catalog-onboarding pipeline.

Issuer-source examples checked 2026-11-02:

- [Amex U.S. digital entertainment terms](https://global.americanexpress.com/card-benefits/detail/digital-entertainment/platinum/?linknav=creditintel-contextual-benefits) say eligible Peacock purchases are standalone subscriptions purchased directly; certain third-party bundles, add-ons and gift cards are excluded. Do not claim an Apple TV+ bundle qualifies based only on a provider name.
- [Amex U.K. Platinum wellness terms](https://www.americanexpress.com/en-gb/benefits/dining-and-lifestyle/the-platinum-card/wellness/) explicitly exclude online gift cards/vouchers from that U.K. lululemon credit. The [U.S. Platinum page](https://www.americanexpress.com/us/credit-cards/card/platinum/) describes a different offer; the U.S. online gift-card exclusion was not confirmed from the reviewed source. Jurisdiction and product variant matter.
- Record source URL, publisher, retrieval/verification time, effective dates when stated, evidence and reviewer; distinguish official terms from secondary leads and unknowns. Do not publish automatically extracted claims without review or promise that a specific transaction will receive a credit.

Review each proposed remediation before applying. No product code, credentials or production configuration was changed as part of this review.

## Additional recovery and architecture observations

- The reset-email path in `src/app/api/auth/forgot-password/route.ts:132` points to `/auth/reset-password`, but no reset-password page was found in the current source. Verify the deployed route and recovery flow; the production application URL variable is unset. The password-reset API existing does not prove that the email link works.
- Public signup and password-recovery endpoints have no application-level distributed throttle in the reviewed code, allowing nuisance email generation and costly password-hash attempts if upstream controls do not intervene. Include all such endpoints in the shared limiter review.
- The middleware protects named route prefixes and treats unclassified routes as public. This is a future regression risk, not by itself proof of an exploitable route; use deny-by-default routing plus endpoint-level checks and route inventory tests.
- `src/hooks/useMobileOfflineState.ts` uses a shared localStorage queue key. The hook appeared unused in reviewed application code, so cross-account persistence is a dormant risk until reachability is established.
- Public health endpoint detail and database-query amplification, security headers at the Railway edge, backup encryption/restores, and repository-history exposure remain unverified. Treat them as assessment tasks, not confirmed compromises.

## Final discovery pass — 2026-11-02

- Additional static cross-account checks covered card detail/mutations, benefit event/usage records, onboarding, calendar, lounges and representative server actions. Ownership checks were found in those reviewed paths; no further confirmed cross-account bypass was established beyond HIGH-03. Add two-account integration tests; static review cannot establish complete safety.
- The reviewed lounge raw queries use bound parameters; the examined ingestion paths did not establish a new SQL injection or server-side request forgery vulnerability. This is not proof that every sink is safe.
- GitHub secret-scanning API reported zero open alerts on its first page; code-scanning and Dependabot alert APIs were unavailable to the current credentials or not enabled. An empty alert list is not proof that tracked credentials are safe. The previous public tracked-file finding remains open.
- `/api/auth/user` expects an identity header while middleware classifies `/api/auth` as public and strips that header; source suggests this endpoint returns unauthorized even for a valid cookie. Verify the deployed behavior and remove reliance on it as an identity control.
