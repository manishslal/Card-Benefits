# UI polish browser QA

Run from the repository root:

```sh
npx playwright test --config playwright.ui-polish.config.ts
```

This isolated Vite harness renders the real `DashboardPage`, its components,
ThemeProvider, Toaster and Tailwind/global stylesheet. Playwright intercepts every
`/api/**` request with deterministic in-memory fixtures. The local server does not
start Next.js, access Prisma, change authentication, or contact production.

Test-only adapters provide Next Link/navigation. The Vite transform omits unused
server-action barrel exports (`BenefitTable` and benefit actions); it never replaces
rendered UI. Next's scoped `styled-jsx` transform is not provided, so verify scoped
style behavior again in Next.js before release. These tests verify the actual
Today → dashboard mutation → toast Undo → Today refresh integration.

The fixture clock is fixed to November 1, 2026. Browser traces, failure screenshots
and visual evidence are written under `/tmp/cardtrack-ui-polish-results`.
