# Batch 1 QA — November 1, 2026

Command: `npx playwright test --config playwright.ui-polish.config.ts`

Result: **18 passed (11.5s)** using actual DashboardPage, TodayView, BenefitsGrid,
ThemeProvider and Toaster in isolated browser fixtures.

- Default Today and explicit My Cards URL.
- Across-card expiration ordering and card/absolute/relative date labels.
- Mark used → PATCH → state stores/toast → Today reload; Undo → PATCH → null
  claimedAt → Today reload restores available benefit.
- Failed save preserves available action and announces retry; pending save disables
  action and exposes busy state.
- Returning after an external Undo refreshes dashboard state before marking again.
- Advancing the browser clock through a benefit deadline removes its stale action.
- Delayed refresh responses preserve the card selected while the request was in
  flight (browser regression reproduced red before the latest-selection fix).
- Empty Today links to My Cards.
- Unlimited/multiplier actions route to the correct card without finite-credit PATCH.
- Default annual fee fallback; stale ACTIVE record with ended dates has no Mark used.
- 375/768/1440 widths, light/dark, reduced motion: computed 44px touch target,
  14px text minimum, actual font, no horizontal overflow, visible focus and no
  transition property. Screenshots captured and visually inspected in all six cases.

A visual check found centered benefit titles caused by the global button flex rule;
Today now explicitly aligns them left. Computed alignment and screenshots verify
that fix. Selected-tab visual differentiation remains in the planned next batch.

Evidence directory: `/tmp/cardtrack-ui-polish-results/` (ephemeral).

Limit: fixture browser adapters omit Next's scoped styled-jsx transformation;
production auth, database integration, and actual account state are outside these
isolated tests. No production traffic or data mutation occurs.

Follow-up: both review P2 regressions pass focused and in the full suite. Harness
HMR is disabled so concurrent source edits cannot reload a page during a test.
