# PantryPath UX Audit

Audit date: 2026-10-16  
Tested locally in real Chromium at 1440×900, 820×1180, and 390×844, in dark and light themes. Six persona flows, slow-network emulation, keyboard-only interaction, refresh/history behavior, image loading, dialog focus, and rapid-input behavior were exercised. Playwright was added as a development dependency solely to make this audit reproducible.

## Executive summary

PantryPath now has a clear visual identity, a pleasant guided structure, responsive layouts, working themes, and useful recipe details. The largest adoption risk is trust: selecting many pantry ingredients barely changes the match count, and low-ingredient recipes can outrank recipes that actually use the pantry. Residual category errors such as Bean sprout under Protein and pepper/cheese products under Vegetables make the data feel unfinished. Fast users can reach the question stage before the cuisine request settles, briefly receiving a stale 10,000-recipe question, while rapid keyboard answers can be silently ignored. Mobile is usable, but its clipped stepper, 21×21 completed-step controls, long results page, and recipe-dialog focus bug need attention.

## Issue log

| ID | Step/Screen | Persona(s) affected | What happened (observed behavior) | Why it's a problem for the user | Severity | Evidence | Suggested fix |
|---|---|---|---|---|---|---|---|
| UX-01 | Cuisine → Questions | Tired cook, first-time user | I selected Indian and advanced quickly through the pantry steps. The first question still showed **10,000** matches and asked from the stale global state; only after the first “No” did it update to 206 Indian matches. | A user can answer a question that was not calculated from their selected cuisine, undermining the “smart question” promise. | **Major** | [picky-tablet-no-until-stop.png](audit-screenshots/picky-tablet-no-until-stop.png); `audit-scripts/zero-results.json` | Gate Continue/Questions on the latest request key settling, or retain the loading state until the cuisine-specific question is ready. |
| UX-02 | Live matches | Fridge-cleaner, picky eater | The count changed from 10,000 to 250 after choosing Indian, but stayed at 250 after selecting Spicy, Chicken breast, Rice, and Onion. A “No” answer finally changed it to 142. | “Matches” appears unresponsive to most of the choices users spend time making; it feels like selections are being ignored. | **Major** | `audit-scripts/probe-results.json`; [picky-tablet-cuisine-spicy-dark.png](audit-screenshots/picky-tablet-cuisine-spicy-dark.png) | Explain that pantry and mood choices re-rank rather than filter, and show a second live metric such as “recipes you can make now” that responds to positive selections. |
| UX-03 | Results ranking | Fridge-cleaner | After selecting 27 ingredients, the first results were Cowboy Candy, Lazy Mom’s Focaccia, Sparkling Carrots, and similar recipes. The sidebar continued to prioritize recipes with only 2–4 required ingredients, while the result count remained 10,000. | A fridge-cleaner expects recipes that use many selected ingredients; rewarding a 2/2 recipe over one using 8 pantry items defeats that goal. | **Major** | [fridge-desktop-pantry-light.png](audit-screenshots/fridge-desktop-pantry-light.png); [fridge-desktop-results-light.png](audit-screenshots/fridge-desktop-results-light.png) | Add pantry-utilization as a ranking term: percentage complete first, then number of confirmed pantry ingredients used, then missing count/mood. |
| UX-04 | Protein and Vegetable chips | Fridge-cleaner, first-time user | Protein contained **Bean sprout**. Vegetables contained **Coarse black pepper, Cracked black pepper, Lemon pepper, Mashed potato, Monterey jack pepper cheese, Tomato juice, Tomato puree, White pepper**, and other non-vegetable/prepared items. | Wrong categories make the dataset look unreliable and force users to scan irrelevant choices. | **Major** | [fridge-desktop-protein-light.png](audit-screenshots/fridge-desktop-protein-light.png); [fridge-desktop-vegetable-light.png](audit-screenshots/fridge-desktop-vegetable-light.png) | Curate the fallback-category overrides and exclude seasoning, beverage, cheese, puree/juice, and prepared-food forms from the main vegetable picker. |
| UX-05 | Recipe detail dialog | Keyboard-only user, screen-reader user | After opening a recipe with Enter, keyboard focus stayed on the **View recipe** button behind the modal. Pressing Tab still left focus behind the dialog. Escape did close it. | Keyboard and assistive-technology users can interact with obscured background controls and may not know a dialog opened. | **Major** | `audit-scripts/dialog-results.json`; [probe-recipe-detail-dark.png](audit-screenshots/probe-recipe-detail-dark.png) | Move focus to the dialog/close button, trap Tab within it, mark the background inert, and restore focus to the opener on close. |
| UX-06 | Questions | Keyboard-only user, impatient user | Sending Y, N, S rapidly produced only two recorded answers. A key pressed during the roughly 200–225 ms update was silently ignored because answer controls were disabled. | Users can believe an answer was saved when it was discarded; this becomes much worse on slow connections. | **Major** | `audit-scripts/probe-results.json`; [keyboard-desktop-question-shortcuts-dark.png](audit-screenshots/keyboard-desktop-question-shortcuts-dark.png) | Queue one pending shortcut, or provide explicit “wait for next question” feedback and reject input with an audible/visible cue. |
| UX-07 | Initial discovery load | All mobile personas, slow connections | Under Slow 3G emulation, `/discover` took **20,085 ms** to become interactive. | A 20-second wait is likely to cause abandonment before users see the core product. | **Major** | Timing in `audit-scripts/audit-results.json`; [slow3g-mobile-cuisine-dark.png](audit-screenshots/slow3g-mobile-cuisine-dark.png) | Render cached cuisine/ingredient metadata immediately, reduce initial JS, cache the discovery response, and profile the server/API round trip separately in production. |
| UX-08 | Mobile stepper | Mobile one-thumb user | At 390 px, the six-step strip is clipped after part of Vegetable. Completed-step buttons measure about **21×21 px**, below the 44×44 target. | Progress is incomplete at a glance and the small controls are difficult to tap accurately. | **Major** | [mobile-thumb-dark-question.png](audit-screenshots/mobile-thumb-dark-question.png); measurements in `audit-scripts/audit-results.json` | Use a horizontally scrollable stepper with fade affordances or a compact “Step 5 of 6” mobile variant; enlarge each step’s hit area to at least 44 px. |
| UX-09 | Picky flow/results | Picky or restricted eater | With Indian + Chicken + Spicy selected and six “No” answers, results began with Calcutta Style Beef Curry and Tandoori Spice Blend; chicken dishes appeared later. | Many users interpret choosing a protein as a preference or restriction, even though the screen technically asks what they have. The output can feel wrong or unsafe. | **Major** | [picky-tablet-results-dark.png](audit-screenshots/picky-tablet-results-dark.png) | Clarify that unselected proteins remain possible, or add an explicit “only show recipes using these proteins / exclude other proteins” choice. |
| UX-10 | Questions | Picky eater, tired cook | Twenty consecutive “No” answers still left 17 matches and the app was prepared to keep asking. The user could manually show results, but there was no fatigue-based stop or “good enough” prompt. | The flow can outlast the patience benefit promised by adaptive questioning. | **Minor** | `audit-scripts/zero-results.json`; [picky-tablet-no-until-stop.png](audit-screenshots/picky-tablet-no-until-stop.png) | Add a soft cap around 8–10 questions and promote results once marginal information gain becomes small. |
| UX-11 | Starch and Vegetable chips | Fridge-cleaner | The expanded list included Oats, Old fashioned oat, and Quick oat, plus Pasta and Penne pasta. Several labels were awkwardly singular, including “Red pepper flake” and “Cumin seed.” | Near-duplicates and raw-looking grammar make the canonical layer feel incomplete. | **Minor** | [fridge-desktop-starch-light.png](audit-screenshots/fridge-desktop-starch-light.png); `audit-scripts/zero-results.json` | Decide which variants materially affect matching, merge the others, and add curated display/question labels for fallback ingredients. |
| UX-12 | Results | Mobile one-thumb user | The mobile results page renders 20 large cards and measured roughly 10,085 px in the captured flow. Pagination exists only at the bottom. | Reaching pagination or restart controls requires a very long one-thumb scroll. | **Minor** | [mobile-thumb-dark-results.png](audit-screenshots/mobile-thumb-dark-results.png) | Show 8–10 cards per mobile page or use an accessible Load more control near the current viewport. |
| UX-13 | Browser navigation | First-time confused user | In-app Back and completed steps preserved state, and refresh restored Bacon correctly. The browser Back button left discovery entirely and returned to the landing page instead of moving to the prior wizard step. | Users commonly use browser history for multi-step flows and may think they lost their place. | **Minor** | [confused-tablet-refresh-protein-light.png](audit-screenshots/confused-tablet-refresh-protein-light.png); [confused-tablet-browser-back-light.png](audit-screenshots/confused-tablet-browser-back-light.png) | Store the active step in the URL/history and handle `popstate`, while preserving the existing session state. |
| UX-14 | Result data polish | All users | A rendered title appeared as **Indian Cauliflower &amp; Potatoes**, and another appeared lowercase as **tandoori chicken**. | Visible encoding/capitalization artifacts weaken trust in recipe quality. | **Polish** | `audit-scripts/probe-results.json` | Decode entities and normalize display casing during import without altering source instructions. |

## Drop-off risks

1. **Results do not visibly use a large pantry selection.** A user who selects 27 items and sees Cowboy Candy first may conclude the matching system is superficial.
2. **Slow initial discovery on poor networks.** The measured 20.1-second Slow 3G wait occurs before the user experiences the app’s value.
3. **Dirty ingredient categories.** Bean sprout under Protein and cheese/pepper seasonings under Vegetables immediately damage confidence.
4. **Long adaptive interrogation.** A picky user can answer 20 questions and still have 17 matches with no fatigue-based stop.
5. **Selections appear not to affect the counter.** Mood and positive pantry picks leave the prominent number unchanged, making interaction feel unrewarded.

## Quick wins

1. Override Bean sprout to Vegetables and remove seasoning/cheese/juice/puree entries from the vegetable picker.
2. Add one line beside the count: “Pantry choices improve ranking; No answers narrow matches.”
3. Show “X can be made now” beside total viable recipes so positive selections have visible feedback.
4. Add confirmed-ingredient count as a ranking tie-breaker.
5. Disable or replace the final pantry Continue action until the current discovery request settles.
6. Queue a keyboard answer entered while the next question is loading.
7. Replace the mobile six-cell stepper with “Step 5 of 6 · Questions.”
8. Expand completed-step hit areas to 44×44 px without enlarging their visible circles.
9. Cap the adaptive flow at 8–10 questions and offer results sooner.
10. Decode HTML entities and add question labels for awkward singular fallback names.

## What works well

- The landing message and primary CTA communicate the product quickly.
- Dark and light themes are visually coherent, switch reliably, and persisted after refresh in testing.
- Selected chips have a clear filled state and check icon.
- The initial common-item view avoids presenting the entire ingredient list; Show all and search are available.
- The live preview, count animation, delta treatment, and mobile bottom sheet provide useful feedback when the underlying count changes.
- Images loaded successfully after each lazy image was scrolled into view; no image-request failures occurred in the validation pass.
- Recipe details use real ingredients and instructions and clearly distinguish owned ingredients with checks.
- Refresh preserved wizard progress and selected ingredients through session storage.
- Desktop keyboard focus rings were clearly visible at 3 px, and Y/N/S, Z, Enter, Space, and Escape worked when used at the UI’s pace.
- No horizontal document overflow was detected at 390 px, and the mobile match bar had a comfortable 58 px height.
- The standard Next.js developer badge opened successfully. The reported red “1 Issue” overlay was **not reproducible**; no hydration overlay appeared during any run.

## Persona walkthroughs

### Tired weeknight cook

I kept Anything selected, skipped all three pantry categories, skipped two adaptive questions, and opened results. The automated local flow took 2.775 seconds after launch and required a clear sequence of taps, so the happy path is fast. The app showed 20 results immediately, but the list felt generic because I had supplied almost no information. “Show me what I’ve got” was easy to find.

### Fridge-cleaner

I expanded each category and selected nine proteins, nine starches, and nine vegetables. Selection feedback and the pantry count were strong, but the live count stayed at 10,000 and the top recipes favored very short ingredient lists rather than recipes using the 27 confirmed items. The expanded lists exposed category contamination and near-duplicate oat/pasta forms. This was the most disappointing persona because it required the most input and received the least convincing payoff.

### Picky or restricted eater

I selected Indian, Chicken, and Spicy, then answered No to onion, garlic, garam masala, milk, cardamom, and lemon juice. Questions were individually clear and negative answers narrowed the count, but the result ordering still led with beef curry and a spice blend. Continuing the all-No test to 20 questions left 17 recipes, which felt excessive. This persona needs a clearer distinction between pantry availability, preference, and exclusion.

### First-time confused user

I selected and deselected a chip, went back through the visible controls, jumped to a completed step, refreshed during Protein, and used browser Back. In-app navigation retained the selected cuisine and refresh restored the selected Bacon chip. Browser Back returned to the landing page rather than the previous wizard step. The stepper’s checked completed states helped recovery on tablet.

### Keyboard-only user

I completed the flow with focus, Enter, Space, Y/N/S, Z, and Enter on results. Focus rings were strong and standard controls were reachable. Rapid Y/N/S input dropped one answer while the network update was pending. Opening a recipe left focus behind the modal, which is the main keyboard blocker.

### Mobile one-thumb user

I completed both dark- and light-theme flows at 390×844, opened the match sheet, answered a question, and viewed results. The sticky 58 px match bar was easy to tap, the page did not scroll horizontally, and major action buttons were comfortable. The stepper was clipped and its completed-step controls were only 21×21 px. Twenty result cards created a very long page before pagination and restart controls.

## Accessibility summary

Keyboard operation is mostly functional: native buttons and links respond to Enter/Space, shortcut hints match working keys, and visible focus outlines measured 3 px. The recipe dialog is a serious exception because focus remains on the obscured result card and is not trapped inside the modal. The accessible tree exposed useful names for theme, pantry, answer, navigation, and recipe actions, and the live match section uses a polite live region; a full auditory screen-reader session was not performed. Selected chips expose pressed state, and both themes were readable in visual review. On mobile, completed step controls measured 21×21 px and fail the recommended 44×44 touch target, while the primary buttons and match bar met or exceeded it.

## Open questions

- Does selecting a protein mean “I have this,” “prefer recipes using this,” or “only show this protein”? The current copy and ranking produce different user expectations.
- Should positive pantry selections change the prominent match count, or should the UI present separate viable and make-now counts?
- Are oats versus old-fashioned/quick oats and pasta versus penne intended to remain distinct for substitution accuracy?
- Is a 20-card mobile page intentional, or can the mobile page size be lower than desktop?
- Should browser Back navigate wizard history rather than leave discovery?
- Is Spicy a soft ranking preference or an expected filter? Current results include neutral items such as ghee, lemonade, and cinnamon toast.
- The adaptive flow did not reach zero results during the all-No run, so the zero-result recovery UI could not be exercised through natural question ordering.
- Slow 3G timing was measured against the local development build. Production asset caching and hosting may improve it, so repeat this measurement against the deployed build before setting a performance budget.
- One console 404 occurred once without a captured URL and did not reproduce. Rapid chip changes produced aborted `/api/discover` requests as expected from request cancellation; all completed API responses were HTTP 200.

## Audit artifacts

- Screenshots: [`audit-screenshots/`](audit-screenshots/)
- Full persona results: [`audit-scripts/audit-results.json`](audit-scripts/audit-results.json)
- Focused count/image/detail results: [`audit-scripts/probe-results.json`](audit-scripts/probe-results.json)
- Dialog focus results: [`audit-scripts/dialog-results.json`](audit-scripts/dialog-results.json)
- All-No question run: [`audit-scripts/zero-results.json`](audit-scripts/zero-results.json)
- Reproduction scripts: [`audit-scripts/run-audit.mjs`](audit-scripts/run-audit.mjs), [`audit-scripts/probe-findings.mjs`](audit-scripts/probe-findings.mjs), [`audit-scripts/probe-dialog.mjs`](audit-scripts/probe-dialog.mjs), and [`audit-scripts/probe-zero.mjs`](audit-scripts/probe-zero.mjs)
