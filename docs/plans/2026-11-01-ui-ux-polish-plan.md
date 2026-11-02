# CardTrack UI/UX refinement plan

Status: approved by the user. Implementation proceeds in batches, with QA after each batch.

- Batch 1: Today, deadline/action clarity, reliable save/Undo, status and fee messages — complete: 26 focused unit/render tests, 18 browser checks, production build, and independent review passed.
- Batch 2: compact card selection, unified filters, summary hierarchy — complete: independent review and 12 browser checks passed; mobile clipping issues were fixed and rechecked.
- Batch 3: forms, navigation, visual consistency, gradients, motion, accessibility — complete: 56 browser checks passed, with the final mobile footer adjustment rechecked separately; independent review and production build passed.

## Intent and evidence

Preserve the existing CardTrack identity and capabilities while making everyday use easier for people who are less comfortable with technology. User-confirmed priority: find benefits expiring soon and mark them used. The user also confirmed that the signed-in Chrome session is available for visual review.

Reviewed the signed-in production My Cards, Today, calendar, History, Add Card dialog, Settings Profile, and Preferences using Chrome. Reviewed active components with the installed taste skill (`design-taste-frontend`) and Impeccable. An independent source design review and an independent detector/accessibility review informed this plan. The Impeccable static scan returned zero findings; manual review still identified usability and accessibility issues. Mobile, light theme, runtime contrast, screen-reader behavior, and authenticated write actions were not comprehensively tested.

## Proposed changes, in implementation order

- **1. Correct confusing status and value messages.** Investigate benefits displaying both “Active” and “Period ended,” the “Free Card” label alongside a nonzero annual fee, and annual-fee messaging that can imply potential value is already recovered. Separate available value, tracked value used, and annual fee. Make current and historical periods explicit. Check whether empty Today/History states accurately describe available data before polishing their messages. If the cause extends into period generation or other backend behavior, identify that work separately before expanding scope.
- **2. Shorten the path to benefits.** Make the Today view the clearest route to upcoming expirations across cards, ordered by nearest deadline and paired with visible “Mark used” actions. Use plain-language deadlines such as “Expires in 3 days · Nov 4,” with explicit card names. Retain access to other available benefits when no urgent items exist. Reduce the welcome area's height. Keep Today / My Cards / History, give the active tab a persistent visible treatment, and put a compact selected-card header, a brief summary, a single toolbar, and benefits in a clear reading order on My Cards. Move secondary annual analysis into an expandable details area. The first actionable benefit should be visible on a typical desktop viewport when benefits exist.
- **3. Simplify card selection.** Preserve recognizable card designs and the expanded wallet presentation, but make a compact labeled selector the everyday view. Show the selected product name and nickname clearly; provide a searchable chooser for longer wallets and an obvious way to expand card artwork. Ensure sticky controls do not cover content or focused items.
- **4. Unify search and filtering.** Group search, period, status, and sorting into one coherent toolbar. Keep commonly used choices visible; progressively reveal secondary options. Show active constraints and a single Clear filters action that actually clears search, period, and quick filters. Use the same accessible dropdown pattern for period and sort.
- **5. Make benefit cards easier to act on.** Organize each card around benefit name, available amount or entitlement, deadline, and a visibly labeled action. Standardize “Mark used,” “Used this period,” and Undo where appropriate to the benefit type; keep edit secondary. Reduce redundant date/cadence badges, clarify usage versus elapsed-time progress, and let important names and deadlines wrap. Preserve category grouping and existing usage capabilities.
- **6. Improve guidance and forms.** Refine the existing Add Card and Edit dialogs with clear required fields, short contextual help, searchable card choices, and optional details disclosed only when useful. Explain annual card renewal separately from benefit reset schedules. Preserve entered values on errors and show errors next to the relevant field. Add useful next actions to Today, History, first-run, and filtered-empty states; avoid a mandatory tour.
- **7. Make navigation and settings consistent.** Use matching destination names and selected states across desktop and mobile. Keep the existing task tabs discoverable across related screens. Clarify where card management belongs versus profile and account preferences. Assess existing Lounges and Assistant destinations before giving them more prominence; do not promote incomplete functionality as part of visual polish.
- **8. Refine spacing, typography, and surfaces.** Build on the existing tokens and blue/navy identity. Establish consistent page gutters, section gaps, card padding, control heights, and aligned numeric values. Reduce oversized headings above routine controls, improve small supporting text, and separate sections with spacing, subtle tone changes, and restrained borders. Improve both light and dark themes.
- **9. Add deliberate gradients and depth.** Apply subtle gradients to selected-card artwork and selected primary-action surfaces. Use restrained elevation for dialogs and interactive elements, and clear hover/pressed/selected feedback. Keep dense benefit text on stable readable surfaces, and maintain a consistent meaning for status colors.
- **10. Standardize motion and feedback.** Refine existing animations rather than adding overlapping systems. Use approximately 150–250 ms for routine tab, filter, disclosure, dialog, and selection transitions. Smoothly update progress and confirm successful actions without blocking input. Avoid unexpected carousel collapse, layout jumps, repeated entrance choreography, and misleading animation on informational panels. Cover inline loading shimmer and smooth scrolling with a reduced-motion alternative.
- **11. Validate mobile and accessibility throughout.** Keep important controls comfortably tappable, normally at least 44 px, including sticky-header actions. Check keyboard and screen-reader operation of dialogs, tabs, card selection, and dropdowns; repair the Add Card select's label association. Test zoom, long benefit/card names, large wallets, no results, loading, failure, and slow connections. Use a stable single-column benefit layout and existing bottom navigation appropriately on phones.

## Delivery sequence and review gates

- **Stage 1 — clarity:** items 1–5, led by the Today expiration-to-completion workflow. Review finding a benefit due soon, understanding its card and deadline, marking it used, and undoing an accidental mark before applying the same patterns elsewhere.
- **Stage 2 — consistency and visual craft:** items 6–9. Review desktop and mobile examples in both themes.
- **Stage 3 — motion and completion:** item 10 and remaining accessibility/state work from item 11. Accessibility is a constraint on every stage, not a final add-on.
- Before shipping, verify a new or less technical user can find a benefit, identify its deadline, record use, undo an accidental action, switch cards, clear filters, and return to the main view without explanation. Validate representative phone/tablet/desktop layouts, keyboard focus, reduced motion, and contrast.
- Keep the existing deployment-recovery security and test-baseline findings in `future-fixes.md` visible during delivery; a clean visual scan is not proof those separate issues are resolved.

## Implementation boundaries

This is refinement of the current app. Implementation of the approved UI scope is authorized. Avoid unrelated dependency upgrades, production data changes, and authentication changes. Validate each batch before continuing; do not treat automated fixture QA as a production deployment. Any backend work discovered while resolving contradictory UI states should be separately described rather than hidden in a styling change.

## Primary implementation surfaces

- `src/app/dashboard/page.tsx`
- `src/app/dashboard/new/components/UnifiedFilterBar.tsx`
- `src/app/dashboard/new/components/SearchSortBar.tsx`
- `src/features/benefits/components/grids/BenefitsGrid.tsx`
- `src/features/benefits/components/TodayView.tsx`
- `src/features/benefits/components/BenefitHistoryTimeline.tsx`
- `src/features/cards/components/modals/AddCardModal.tsx`
- `src/features/cards/components/CardROIBanner.tsx`
- `src/shared/components/features/CardCarousel.tsx` and related card selectors
- `src/shared/components/layout/AppHeader.tsx`
- `src/components/BottomNav.tsx`
- Existing settings components, design tokens, global styles, and animation styles
