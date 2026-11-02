# Batch 2 browser QA

Ran `npx playwright test --config playwright.ui-polish.config.ts tests/ui-polish/batch2.spec.ts --output /tmp/cardtrack-batch2-final` against the local Vite harness with mocked APIs and fixed fixture data. Chromium: **12 passed** on November 2, 2026.

The suite exercises native card selection and artwork expansion, large-wallet search with selected-card preservation, global reset of period/search/quick view/sort including a pending search debounce, History controls, keyboard ownership, selected-tab styling, and mobile/tablet/desktop layouts at 375/768/1440px in light and dark themes. It verifies theme application, document overflow, key control sizes, quick-filter content sizing and target heights, and the visible period label. Screenshots are stored in `/tmp/cardtrack-batch2-evidence/` for this run.

Two mobile defects were observed in both themes during review: the selected Period label was truncated and quick-filter labels overlapped. A browser assertion reproduced the period failure before the changes. After fixes, both layouts were visually inspected and all assertions passed.

Scope limits: mocked API responses and Chromium only; this does not exercise a production account or certify every browser, screen-reader combination, or app workflow.
