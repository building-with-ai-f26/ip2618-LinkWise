# LINKWISE — BUILD 5 PHASE 2: VISUAL SYSTEM + NAVIGATION SHELL

**Branch:** `build5-connection-copilot` (unmerged, not deployed)
**Commit (Part 1 validation, prerequisite):** `f2391fa`
**Commit (Phase 2):** `36d3f2b`
**Status:** Phase 2 complete, per strict scope (visual tokens + navigation shell only). **STOPPING HERE — awaiting approval before any Today/Commutes/Ask screen redesign.**

---

## PRIVACY — MOCKUP HANDLING

The three attached design screenshots (`TODAY.png`, `COMMUTES.png`, `ASKS.png`) were reviewed locally only and contain identifying personal details (a named home neighborhood, a named workplace cross-street, unverified "On time"/weather claims, and an unconfirmed-boarding assistant message). They were:
- **Not committed.** Added to `.gitignore`; confirmed via `git check-ignore -v` before any work began, and reconfirmed untracked after every subsequent commit.
- **Not quoted or described with their specific personal details** anywhere in code, comments, commit messages, or this report — only general layout direction (purple header, white cards, vertical route timeline, weekly schedule rows, 3-tab bottom nav) informed the implementation.
- **A second, pre-existing privacy issue was found** while running the required §3a privacy check (unrelated to the mockups): `tools/build_schedules.mjs` still hardcoded a personal-looking sample (`destinationLabel: 'NYU'`) into the git-ignored, local-only `hblr_schedule.json` — a leftover the Build 4 privacy fix never reached. Not a public exposure (confirmed git-ignored/untracked throughout), but fixed to a generic `'Destination'` label, matching the already-fixed public flagship.

---

## PART 1 PREREQUISITE (completed before Phase 2, commit `f2391fa`)

Two more real bugs were found and fixed while completing the two validation checks you required before Phase 2:
1. **Zero-buffer connection reuse**: the missed-train recompute could "catch" an HBLR departing the exact same minute the inbound PATH arrived (a real, verified 0-minute "transfer" using the official GTFS data). Fixed to use the transfer-aware `onwardDepartures()` (same fix pattern as the earlier chronological-validity bug). Corrected result: missing 5:04 PM → 5:12 PM PATH → the real next *feasible* HBLR is 5:44 PM, arriving 5:56 PM (17-min arrival delay), not the previously wrongly-reported 5:27 PM/5:39 PM (0-min delay).
2. **Station vs. destination arrival**: `journeyBreakdown(c, sel.plan, c.walk)` read a field, `c.walk`, that doesn't exist on any real commute (the real field is `c.walkMinutes`) — a rider's own validated walking estimate was silently discarded every time. Fixed to read the real field. Added an explicit `arrivalIsStationOnly` flag to every `calculateJourneyMetrics()` return path; the dashboard and copilot now say "Station arrival" / "You'll arrive at the station" whenever no validated walking estimate exists, never implying an office/classroom arrival without accounting for onward travel.

Both fixes, reproductions, and dedicated regression tests are detailed in commit `f2391fa` and were required before any UI work could honestly present these journeys as verified.

---

## 1. FILES CHANGED (Phase 2 commit `36d3f2b`)

| File | What changed |
|---|---|
| `docs/app/index.html` | New `--brand`/`--brand-2` values + removed gradients (design tokens); new `.app-header`/`.bottom-nav`/`.nav-tab`/`.tab-view` CSS; new header + bottom-nav HTML markup; existing `.wrap` wrapped as `#view-today`; z-index/positioning fixes for the pre-existing drawer/sheet/chat-panel/FAB so they layer correctly against the new fixed nav |
| `docs/app/app.js` | New `activeTab` state; new `switchTab()`, `initAppShell()`, `renderHeader()`, `headerDateLabel()`, `headerGreeting()` functions; existing FAB and "My Commutes" button handlers routed through `switchTab()`; `initAppShell()` wired into `init()` |
| `AGENTS.md` | Rule 11 updated to the new brand tokens, in the same commit as the CSS |
| `tools/build_schedules.mjs` | Privacy fix: generic `destinationLabel` instead of `'NYU'` in the local-only sample |
| `tests/app_shell_navigation.test.js` | New, 24 tests |

**Explicitly NOT changed:** any Today/Commutes/Ask screen *content* (dashboard rendering, drawer rendering, chat message rendering), persistence functions, `localStorage` schema, `ScheduleService`, `calculateJourneyMetrics()`/`commutePlan()`/`suggestCommuteId()` (beyond the Part 1 bug fixes already covered separately), or the Connection Copilot's intent/response logic.

---

## 2. DESIGN TOKENS IMPLEMENTED

| Token | Old value | New value |
|---|---|---|
| `--brand` | `#6D28D9` (electric violet) | `#57068C` (NYU purple) |
| `--brand-2` | `#8B5CF6` | `#8900E1` (accent purple) |
| Body background | `radial-gradient(...)` cream gradient | Solid `#f1f1f4` |
| Primary button background | `linear-gradient(135deg, var(--brand), var(--brand-2))` | Solid `var(--brand)` |
| All `rgba(124,58,237,*)` / `rgba(109,40,217,*)` tints (12 occurrences) | Old violet hue | `rgba(87,6,140,*)` — matches new brand |
| Focus state | None defined globally | `:focus-visible { outline: 2px solid var(--brand-2); }` |

White cards (`--card: #ffffff`), thin neutral borders (`--border`), and minimal shadows already existed in the prior design and were preserved/reused, not reinvented.

---

## 3. NAVIGATION BEHAVIOR

- **Three tabs (Today/Commutes/Ask)** in a fixed bottom nav, native `<button>` elements with `role="tab"`/`aria-selected` — keyboard-accessible by default (Tab + Enter/Space), no custom key-handling needed.
- **Today** shows the existing dashboard + countdown (`#view-today`), unmodified.
- **Commutes** calls the existing `openCommutesDrawer()` — same drawer, same rendering, now also reachable (and nav-highlighted) from the bottom nav.
- **Ask** opens the existing chat panel via the same `copilotOpen`/`panel.style.display` state the floating FAB already used — routed through one shared `switchTab()` function so there is never more than one source of truth for "is chat open," and therefore never a duplicate active chat widget.
- **Active tab state** is mutually exclusive and reflected in `aria-selected` on all three buttons simultaneously (verified: selecting one always clears the other two).
- **State preservation**: switching tabs never destroys or re-renders anything — it only toggles `display`/open-classes on already-persistent DOM — so chat history, in-progress onboarding drafts, and the live countdown's internal state all survive tab switches automatically (verified in tests).
- **First-run**: a visitor with no saved (non-demo) commute now lands on the Commutes tab (which opens the existing drawer, exposing the "create a commute" entry point) instead of the previously-shown empty Today welcome screen. A commute-only-of-demo-type (e.g. the MTA LIVE demo) still correctly counts as "no real saved commute."
- **No overlapping content**: found and fixed a real overlap where the floating chat FAB would have collided with the new fixed bottom nav — repositioned (not removed) to sit above it.
- **Desktop**: a `min-width: 600px` media query centers the header and nav to the app's existing `560px` reading width instead of stretching edge-to-edge.

---

## 4. PRESERVATION OF EXISTING FUNCTIONALITY

Explicitly verified, not assumed:
- ✅ Saved commutes, `localStorage` persistence, create/edit/delete, weekday recurrence — untouched (no persistence code modified in this phase).
- ✅ `ScheduleService`, `calculateJourneyMetrics()`, `commutePlan()`, `suggestCommuteId()` — untouched in this phase (their Part 1 bug fixes are a separate, already-committed change).
- ✅ Connection Copilot — untouched in this phase.
- ✅ Manual leg advancement ("I'm on this train → Next leg") — untouched; state preservation tests confirm `activeLegIndex`/`legBoarded` survive tab switching.
- ✅ Privacy masking — re-verified; no masked class was renamed, and the new header/nav elements carry no personal data, so no new masking entries are needed.
- ✅ MTA LIVE demo — untouched; still reachable via the existing "Explore" button (unchanged, since Explore isn't part of the new 3-tab taxonomy).
- ✅ DEMO/SCHEDULED/LIVE/MOCK labeling — untouched in this phase.
- ✅ Old commute drawer and floating chat panel — **not removed**, exactly as instructed; both remain fully functional and are now also reachable via the new nav.

---

## 5. FULL TEST RESULTS

```
Schedule Logic:              196/196
Build Schedules:               31/31
Privacy Regression:            31/31
Final Validation:               61/61
Journey Metrics:                12/12
Persistence:                    30/30
Connection Copilot:            109/109
Missed Train Logic:             27/27
Context-Aware Inference:        40/40
Browser-Level Integration:      30/30
Build 5 Recovery Acceptance:    36/36
App Shell Navigation (NEW):     24/24
──────────────────────────────────────
TOTAL:                         627/627  (100%)
```

Previous total (before Part 1 validation + Phase 2): 595. Added: 8 (Part 1 validation) + 24 (Phase 2 nav shell) = 32. `node --check` passes on both modified application files.

**AGENTS.md §3a checks, run explicitly:**
- ✅ All 5 core suites green.
- ✅ Privacy grep (`nyu` in `docs/app/data/*.json`) clean — after the `tools/build_schedules.mjs` fix.
- ✅ PostHog `maskTextSelector` present and unchanged; re-verified no masked class was renamed.
- ⚠️ The literal "no hardcoded color" grep still flags several hex values — all of them are **pre-existing semantic status colors** (comfortable/tight/urgent states, the PostHog notice banner's inline styles) that were already hardcoded before this phase and are unrelated to the brand-token question; they are not newly introduced and not part of any old/new brand conflict. Separately and specifically: the old brand color `#6D28D9` is confirmed **absent from every active CSS rule** — its only two remaining appearances are inside explanatory prose (code comments / this report) documenting that it was replaced, not live styles.

---

## 6. REGRESSIONS AND LIMITATIONS

**No regressions found.** All pre-existing tests continued to pass unmodified; the 32 new tests specifically target the new code paths (Part 1 fixes + Phase 2 shell).

**Limitation, stated plainly per your instruction not to overclaim:** no real browser (Puppeteer/Playwright/system Chrome) was available in this environment, confirmed in earlier Build 5 sessions and not re-installed without separate approval. Every verification above is against the **real, unmodified** `app.js`/`index.html` executed in a Node `vm` sandbox with a fake-DOM stub supporting exactly the attributes the shell code uses (`classList`, `setAttribute`/`getAttribute`, `style.display`) — this is real evidence that the navigation **state machine** is correct, but it is **not** evidence of actual visual rendering, true tap-target sizing, real responsive breakpoint behavior, or real keyboard-focus visuals. I am not claiming manual browser testing occurred.

---

## 7. EXACT STEPS FOR YOUR MANUAL BROWSER REVIEW

```bash
cd docs/app
python3 -m http.server 8000
# open http://localhost:8000/ in a real browser, and in a phone/responsive view
```

1. **First load (clear localStorage first, or use a private window):** confirm you land on the **Commutes** tab/drawer (not an empty Today screen), and the header reads "Your commutes."
2. **Create a commute**, then confirm you can navigate to **Today** and see the existing dashboard/countdown, with the header showing a time-of-day greeting (not "On time" or any live claim).
3. **Tap each of the three bottom-nav tabs** in sequence: confirm the correct one is visually highlighted each time, confirm Today/Commutes/Ask content actually changes, and confirm there is never a moment where two tabs look simultaneously active.
4. **Open the Ask tab**, send a message, then switch to Today and back to Ask — confirm your chat history is still there (state preservation).
5. **Open Commutes, start editing a commute, switch to Today, switch back to Commutes** — confirm your in-progress edit wasn't lost.
6. **Check the floating chat button**: confirm it no longer visually overlaps the bottom nav, and confirm clicking it opens the same Ask panel (no duplicate chat widgets ever visible at once).
7. **Resize to a desktop width (≥600px)**: confirm the header and bottom nav are centered to the app's content width rather than stretching full browser width.
8. **Tab through the bottom nav with the keyboard only** (no mouse): confirm each tab receives a visible focus outline and Enter/Space activates it.
9. **Check contrast**: white text on the purple header, and the purple-on-white nav active state, should both be clearly legible.
10. **Confirm nothing from the old UI is missing**: the "My Commutes"/"Explore" pill buttons and the floating chat FAB should all still work exactly as before, in addition to the new nav.
11. **Check DevTools → Console** for any errors throughout.

---

## DELIVERY CONFIRMATION

- ✅ Visual tokens implemented, AGENTS.md rule 11 updated in the same commit.
- ✅ Functional Today/Commutes/Ask navigation shell, reusing all existing screens unmodified.
- ✅ No saved commute, persistence, or calculation code broken — verified, not assumed.
- ✅ 627/627 automated tests passing.
- ✅ Two additional real bugs found and fixed as Part 1 prerequisites, with dedicated regression tests.
- ❌ No Today/Commutes/Ask screen redesign performed — explicitly deferred.
- ❌ No old UI removed — explicitly deferred to Phase 6.
- ❌ No merge, no deploy.
- ❌ No manual browser testing claimed — explicit limitation stated above.

**Commit hashes:** `f2391fa` (Part 1 validation prerequisite), `36d3f2b` (Phase 2 visual system + navigation shell).

**STOPPING HERE per your instruction. Awaiting your approval of the navigation shell (ideally after your own manual browser review) before beginning the Today screen redesign.**
