# PantryPath UX Audit Recheck

Recheck date: 2026-10-16  
Build: local Next.js app backed by the existing Supabase/PostgreSQL catalog

## Outcome

All 14 audited issues are fixed in the current workspace. The automated matrix completed 36 of 36 combinations: six personas at 1440×900, 820×1180, and 390×844 in both light and dark themes. No run had horizontal document overflow. Result views rendered 10 cards initially.

| Issue ID | Status | Evidence                                                                                                                                                         | Notes                                                                                                                                                                                                                                                     |
| -------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UX-01    | Fixed  | `database-backed discovery UI > waits for the Indian request before showing the first question`; `scripts/probe-results.json`                                    | The final pantry action stays disabled until the cuisine, mood, selections, and answers request key settles. The Indian question is rendered from the Indian response. Aborted or out-of-order responses cannot replace newer data.                       |
| UX-02    | Fixed  | `scripts/fridge-recheck.json`; `screenshots/recheck-fridge-27-results-light.png`                                                                                 | The live panel now reports total matches, can-make-now, and need-1–2-extras. Every settled selection animates all metrics and shows a numeric delta or “Rechecked” when an accurate count does not change. Helper copy explains ranking versus filtering. |
| UX-03    | Fixed  | `lib/ranking.test.ts`; `scripts/fridge-recheck.json`                                                                                                             | The 27-item run leads with recipes using five or six confirmed items. The old low-ingredient leaders are gone from the top five.                                                                                                                          |
| UX-04    | Fixed  | `lib/ingredients.test.ts`; `data/ingredient-alias-report.json`; `screenshots/fridge-desktop-protein-light.png`; `screenshots/fridge-desktop-vegetable-light.png` | Bean sprouts appear under Vegetables. The audited peppers, cheese, juice, puree, and prepared potato forms are routed out of the picker. The report found zero denylist violations.                                                                       |
| UX-05    | Fixed  | `scripts/dialog-results.json`; `screenshots/probe-recipe-detail-dark.png`                                                                                        | Focus moves to the close button, Tab and Shift+Tab stay in the dialog, background siblings are inert, body scroll is locked, Escape closes, and focus returns to the opening View recipe button.                                                          |
| UX-06    | Fixed  | `database-backed discovery UI > queues rapid Y, N, S shortcuts and records all three in order`; `scripts/probe-results.json`                                     | Two pending inputs can queue behind the active answer. The focused probe recorded three answers from rapid input.                                                                                                                                         |
| UX-07    | Fixed  | `scripts/audit-results.json`; `screenshots/slow3g-mobile-cuisine-dark.png`                                                                                       | Slow 3G time to the usable cuisine step fell from 20,085 ms to 1,655 ms in the comparable local browser test. Initial discovery is server-rendered from a process-cached bootstrap response, so the browser does not wait for its first API round trip.   |
| UX-08    | Fixed  | `scripts/recheck-matrix.json`; `screenshots/recheck-one-thumb-mobile-dark.png`; `screenshots/recheck-one-thumb-mobile-light.png`                                 | Below 640 px the six-cell control is replaced by “Step X of 6” and a progress bar. The 390 px runs had no clipping or horizontal overflow.                                                                                                                |
| UX-09    | Fixed  | `lib/ranking.test.ts`; `screenshots/picky-tablet-results-dark.png`; `scripts/audit-results.json`                                                                 | Indian + Chicken + Spicy + six No answers now leads with a chicken recipe. “Only use what I picked” is available in the live panel and results and is off by default.                                                                                     |
| UX-10    | Fixed  | `scripts/zero-results.json`                                                                                                                                      | Adaptive questioning stops after 10 answers; the run stopped with 36 matches and explained that ten answers were enough. It also stops at 10 or fewer candidates or when best-question entropy is below 0.18.                                             |
| UX-11    | Fixed  | `lib/ingredients.test.ts`; `data/ingredient-alias-report.json`                                                                                                   | Old fashioned oats and quick oats merge into Oats. Penne pasta merges into Pasta. Red pepper flakes and cumin seeds have curated plural display and question labels.                                                                                      |
| UX-12    | Fixed  | `scripts/recheck-matrix.json`; `screenshots/mobile-thumb-dark-results.png`                                                                                       | Results start at 10 cards. Load 10 more sits below the grid, and Start over remains easy to reach on mobile. The frontend never asks for more than 20 rows.                                                                                               |
| UX-13    | Fixed  | `scripts/audit-results.json`; `screenshots/confused-tablet-browser-back-light.png`                                                                               | Each wizard transition writes `?step=…`; popstate restores the prior step while session storage preserves answers. The browser Back probe returned to `?step=cuisine`.                                                                                    |
| UX-14    | Fixed  | `lib/text.test.ts`; `scripts/probe-results.json`                                                                                                                 | Import and API display paths decode HTML entities. All-lowercase recipe titles are title-cased; recipe instructions are untouched.                                                                                                                        |

## Ranking formula

The SQL score is:

`0.70 × completeness + 0.30 × min(log(1 + confirmed owned) / log(9), 1) − 0.35 when the recipe uses none of a nonempty pantry selection`

Completeness includes confirmed ingredients plus assumed staples divided by required ingredients. Results then sort by this blended pantry score, fewest missing required ingredients, mood fit, and stable recipe ID. The logarithmic breadth term rewards a recipe that uses many pantry items without allowing very large recipes to dominate indefinitely.

In the 27-selection fridge run, the live metrics finished at 415 recipes ready now and 3,644 needing one or two extras. The first five recipes used five or six confirmed ingredients and had no missing required non-staples.

## Ingredient decisions

- Merged old fashioned oats and quick oats into `oats` because the current recipe matching does not model preparation-time differences between oat cuts.
- Merged penne pasta into `pasta` because pasta shape is not a required matching constraint in the current catalog.
- Kept Bean sprouts as a distinct ingredient and assigned it to Vegetables.
- Routed coarse black pepper, cracked black pepper, white pepper, and lemon pepper to Seasoning.
- Routed Monterey Jack pepper cheese to Dairy; tomato juice and tomato puree to Pantry; mashed potato to Prepared foods.
- Picker eligibility checks names and aliases, so a fallback displayed as “Pepper” cannot re-enter Vegetables through a `ground pepper` alias.

## Performance profile

The original browser had to hydrate the client and then wait for a blocking discovery request before it could render the cuisine step. The updated `/discover` route sends the cuisine step with a cached bounded response containing 10 recipe cards; later changes continue through the bounded Route Handler. There are no custom web-font downloads, and recipe images remain lazy-loaded.

| Measurement                        |    Before |     After |
| ---------------------------------- | --------: | --------: |
| Slow 3G cuisine step interactive   | 20,085 ms |  1,655 ms |
| Normal desktop landing interactive |         — |  57–77 ms |
| Normal landing CTA to cuisine      |         — | 88–114 ms |

The Slow 3G comparison used the same local development-server method as the original audit, with a warm database/cache. The production build also completed successfully. Deployment latency still depends on the Supabase region and cold connection time.

## Verification

- Vitest: 71 tests passed across 11 test files.
- TypeScript: `tsc --noEmit` passed.
- Build: `next build --webpack` passed.
- Lint: Oxlint reported no remediation errors. One existing unused catch-parameter warning remains in `public/theme-init.js`.
- Ingredient report: 72 aliases merged, 230 deterministic fallbacks, zero near-duplicate pairs, and zero Vegetable picker denylist violations.
- Focused images: all 10 result images loaded after scrolling in `probe-results.json`; cards retain their existing fallback for genuinely missing or failed images. Snapshot-time lazy images may still report `naturalWidth: 0` before entering the viewport.
- Next.js developer badge: it opened and showed no reproducible framework issue or hydration error. The one unexplained 404 from the original audit appeared intermittently as a resource error, without an app overlay; no code fix was invented for it.
- Persona matrix: 36/36 runs passed across all requested viewports and themes.

## Remaining limits

The local production server could not authenticate with the password stored in this shell’s `.env.local`, while the already-running app server had a working Supabase connection and was used for database-backed browser validation. No credentials were read, changed, or committed. Production deployment should continue to use its configured `DATABASE_URL` secret.
