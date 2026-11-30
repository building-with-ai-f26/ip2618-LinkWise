# LINKWISE — BUILD 5 FULL SYSTEM AUDIT

**Type:** Diagnostic only. No implementation performed.
**Date:** December 2, 2026

---

## PHASE 1 — CURRENT STATE (PRESERVED, NOTHING CHANGED)

| Item | Value |
|---|---|
| Branch audited | `build5-connection-copilot` |
| HEAD commit | `4b42892` "Build 5: Final integration validation report" |
| Working tree | Clean (verified before and after this audit) |
| Unmerged Build 5 work | **Backed up**: pushed `build5-connection-copilot` to `origin` (was local-only before this audit — now preserved as `origin/build5-connection-copilot`, 9 commits) |
| Stable deployed Build 4 baseline | `main` @ `f5b8591` — **has zero copilot code**. `docs/app/connection_copilot.js` does not exist on `main`. The Connection Copilot exists **only** on the unmerged branch. |
| Privacy-remediation commits | Present and verified intact on `main`: `78dec72`, `42ad89a`, `247ff78`, `b27637e`. `mock_schedule.json` confirmed to contain zero personal sample data. |
| Destructive actions taken | **None.** No reset, delete, merge, force-push, deploy, or history rewrite. The only action taken was pushing the existing local branch to its own new remote ref (additive, non-destructive). |

**Important correction to the premise:** the reported browser-testing failures could not have been observed against the *deployed* product, because the deployed product (`main`) has no copilot at all. All findings below are against `build5-connection-copilot`, run locally (`python3 -m http.server` per prior instructions). This is itself a finding: **there is currently no deployed Connection Copilot to grade against**; the audit below describes the unmerged feature branch.

---

## WHY THE CURRENT EXPERIENCE IS UNRELIABLE (SUMMARY)

548 passing unit/mock tests created false confidence because they validated **isolated functions against hand-written mock objects**, not the **actual data flow** a real browser session produces. Four concrete, reproduced defects explain every symptom in your bug list:

1. The copilot's "recompute journey after a missed train" logic is hardcoded to assume the *first* leg was missed, even when it resolves a *different* leg — producing a nonsensical 93-minute arrival delay for a 13-minute-late train in a reproduced test.
2. The copilot **always** evaluates journey math as if the rider has not yet boarded (`activeLegIndex` hardcoded to `0`), while the dashboard legitimately stops showing journey data once the rider has boarded past leg 0. They were never disagreeing about *which commute* — they disagree about *what moment in the journey* they're each describing.
3. `calculateJourneyMetrics` can only ever produce transfer/arrival numbers for legs backed by DEMO/SCHEDULED data (which carry a modeled arrival time); plain MOCK legs structurally never carry an arrival time, so any MOCK-only commute **can never** get transfer feasibility — and the copilot's wording ("I don't have ... **yet**") incorrectly implies this is temporary.
4. There is no intent category for "what's my next commute" at all — it isn't a bug, it was simply never built.

None of this was caught by the 548 tests because every one of them either mocked `calculateJourneyMetrics`'s *return value* directly, or exercised only the first-leg-missed path.

---

## PHASE 2 — ACTUAL ARCHITECTURE / DATA FLOW

### 2a. Data flow trace, component by component

| Step | File : Function | Input → Output | Invoked by real browser app? | Transit data source | Works with real persisted commute? | Known issues |
|---|---|---|---|---|---|---|
| Persistence | `app.js:577 loadCommutes()` | reads `localStorage['linkwise_commutes_v1']` → populates module-level `commutes` array | ✅ Yes, called once from `init()` | n/a | ✅ Yes | None found |
| Persistence | `app.js:602 saveCommutes()` | `commutes` array → `localStorage` | ✅ Yes | n/a | ✅ Yes | None found |
| Weekday selection | `app.js:626 suggestCommuteId(now)` | `commutes[]`, `Date` → winning commute `id` or `null` | ✅ Yes — sets `activeCommuteId` at `init()` and on commute deletion | n/a (pure logic) | ✅ Yes, uses real `c.recurringDays` (day-number array) | Fixed this session: `isToday` was hardcoded `true` in the `next_available` branch of `commutePlan` (see below), which this function's scoring depends on |
| Weekday selection | `app.js:829 commutePlan(commute, now)` | commute, `Date` → `{feasible, isToday, board, ...}` | ✅ Yes, via `suggestCommuteId` and `selectLegDepartures` | n/a | ✅ Yes | **Fixed this session** (`isToday: d === 0` now correct for all 3 modes) |
| Service/station ID | `ScheduleService.service()/station()/describeService()` (`app.js:93-246`) | `serviceId` → service/station record or human-readable summary | ✅ Yes, used everywhere | `ScheduleService.doc` (populated from JSON below) | ✅ Yes, including legacy-ID aliasing via `_resolveServiceId` | None found in the resolver itself |
| Schedule lookup | `ScheduleService.upcomingDepartures()` (`app.js:277`) | `serviceId`, `now` → `[{when, arr?}]` | ✅ Yes | `mock_schedule.json` (MOCK) or `demo_schedule.json`/git-ignored `path_schedule.json`/`hblr_schedule.json` (DEMO/SCHEDULED) | ✅ Yes | **Confirmed structural gap**: plain MOCK departures never carry `.arr` (no modeled trip duration). DEMO/SCHEDULED always do. This is not a bug — it's how MOCK data was designed — but nothing downstream treats it as a *permanent* limitation rather than a *transient* one. |
| Journey construction | `app.js:684 selectLegDepartures(c, i, now)` | commute, leg index, `now` → `{deps, transfer, plan}` | ✅ Yes | via `ScheduleService` | ✅ Yes | Leg-1+ branch depends on `legBoarded[i-1]` (real session state) — correct when called by the real app, but the copilot never populates this except in the one missed-train path |
| Transfer calculation | `app.js:1118 calculateJourneyMetrics(c, activeLegIndex, now)` | commute, **must be `0`**, `now` → metrics object or `null` | ✅ Yes, but **only when `activeLegIndex === 0`** (dashboard checks this before calling, `app.js:1515`) | via `selectLegDepartures`/`ScheduleService` | ✅ Yes, for leg-0 state only | **Confirmed root cause.** The function itself refuses (`return null`) for any `activeLegIndex !== 0`. The copilot (connection_copilot.js, 7 call sites) **always** passes literal `0`, never the real `activeLegIndex`, so it never knows it's being asked about a journey already in progress. |
| Dashboard rendering | `app.js:1216 renderDashboard()`, `app.js:1365 renderCountdown()` | commute + metrics → DOM | ✅ Yes | — | ✅ Yes | Correctly gates journey-summary display on `activeLegIndex === 0`; this is intentional, documented product behavior, not a bug |
| Copilot response | `connection_copilot.js:372 generateResponse()` and handlers | parsed intent, commute, `now`, deps → `{text, card, suggestions}` | ✅ Yes, via `app.js:2060 initCopilot()`/`sendMessage()` | same `ScheduleService` instance (shared, not a copy) | ✅ Partially — see root causes below | Multiple confirmed defects, detailed in Phase 4/5 |

### 2b. Duplicated logic / competing sources of truth found

1. **`calculateJourneyMetrics` itself is the single source of truth for transfer/arrival math** — this part is good, not duplicated. The dashboard and copilot both call the *same* function.
2. **The "recompute journey after a missed train" logic in `handleMissedTrain` (connection_copilot.js, lines ~670-710) is NOT shared with anything else in the app.** There is no equivalent "what happens to my final arrival if I catch a later train" function anywhere in `app.js` — verified by searching for `finalArr`/`updatedArrival` across the whole file. This is not duplicated logic so much as **newly invented, under-tested, bespoke logic that only the copilot has**, and it is wrong for any leg other than leg 0 (see Phase 4, Scenario 5).
3. **Comfortable/tight threshold duplication was already found and fixed earlier this build** (copilot now reads `metrics.comfortable`/`metrics.tight` directly instead of re-deriving `>= 7`/`>= 4`) — confirmed still correct, not a current issue.
4. **`getDataSourceLabel` (connection_copilot.js:939) always inspects `commute.legs[0]`**, regardless of which leg a given response is actually about. For a mixed-status commute (e.g., one DEMO leg + one MOCK leg), the `dataSource` badge shown on a card about leg 1 would be wrong.
5. **`leg.station` fallback (connection_copilot.js, 7 occurrences) references a field that does not exist in the real persisted commute schema.** `sampleToCommute()` (app.js:525) and the onboarding save path (`app.js:1955 saveDraft()`) only ever write `{serviceId, preferredTime}` per leg — never `.station`. This fallback only matters when `ScheduleService.describeService()` fails to resolve the leg's `serviceId` (e.g., a stale/unknown service id), in which case the code silently renders the literal string `"undefined"` instead of failing honestly.

---

## PHASE 3 — REAL DATA AVAILABILITY MATRIX

| Service / Operator | Source file | Status today | Stations/routes covered | Departure times | Arrival times | Transfer calc possible? | Downstream arrival calc possible? | Freshness / legal status |
|---|---|---|---|---|---|---|---|---|
| HBLR (Port Imperial ↔ Hoboken), MOCK variant | `mock_schedule.json` | **MOCK** | Port Imperial, Hoboken (both directions) | ✅ Hand-entered array | ❌ Never | ❌ No (no arrival time to measure a transfer against) | ❌ No | Illustrative only, always labeled MOCK |
| HBLR (Port Imperial ↔ Hoboken), DEMO variant | `demo_schedule.json` (upgrades the matching MOCK id via `addScheduledDoc`) | **DEMO** | Same corridor | ✅ | ✅ Modeled trip duration | ✅ Yes | ✅ Yes | Synthetic, clearly labeled, safe to publish |
| PATH (Hoboken ↔ 33rd St), DEMO | `demo_schedule.json` | **DEMO** | Hoboken ↔ 33rd St | ✅ | ✅ | ✅ Yes | ✅ Yes | Synthetic, safe to publish |
| PATH (9th St ↔ Hoboken), MOCK only | `mock_schedule.json` | **MOCK** | 9th St ↔ Hoboken | ✅ | ❌ Never | ❌ No | ❌ No | Illustrative only |
| HBLR (Hoboken ↔ Port Imperial, reverse), MOCK only | `mock_schedule.json` | **MOCK** | reverse direction | ✅ | ❌ Never | ❌ No | ❌ No | Illustrative only |
| PATH real GTFS (local-only) | git-ignored `path_schedule.json` (present on this dev machine only, **not tracked, not deployed**, verified via `git ls-files`) | **SCHEDULED** (local dev only) | Full PATH network per official GTFS | ✅ Real published timetable | ✅ | ✅ Yes, locally | ✅ Yes, locally | Pending NJ TRANSIT/PATH redistribution approval — correctly never committed |
| HBLR real GTFS (local-only) | git-ignored `hblr_schedule.json` (present locally, not tracked) | **SCHEDULED** (local dev only) | HBLR network | ✅ | ✅ | ✅ Yes, locally | ✅ Yes, locally | Same as above |
| MTA Subway (Times Sq, 1 train) | Live GTFS-Realtime fetch, `app.js:190` | **LIVE** | One stop/direction only | ✅ Real-time | N/A (single-stop demo, no transfer modeled) | N/A — not part of any multi-leg commute today | N/A | Official, key-free, CORS-enabled — already verified working |
| PATH real-time (any provider) | — | **Not integrated** | — | — | — | — | — | Explicitly deferred (CORS, no trip-linkage, unconfirmed redistribution permission) per the prior investigation. **Not reopened in this audit.** |

**Critical distinction (as instructed):** PATH/HBLR schedules *exist* as public static GTFS data and the tooling to process them *exists* (`tools/build_schedules.mjs`), but the app **only has usable, authorized SCHEDULED data on an individual developer's machine**, never on the deployed public site and never committed. Every currently-saved commute that uses an evening/reverse-direction leg (`path_9th_to_hoboken`, `hblr_hoboken_to_hblr_port_imperial`) is **permanently MOCK** on the public deployment — no transfer or arrival math is possible for those legs today, full stop. This is a data-availability ceiling, not a bug to code around.

---

## PHASE 4 — REPRODUCED FAILURES (ACTUALLY EXECUTED, NOT INFERRED)

**Method used:** A Node `vm`-sandboxed instance of the real, unmodified `docs/app/app.js`, populated with the real, committed `mock_schedule.json` + `demo_schedule.json`, calling the real, unmodified `docs/app/connection_copilot.js` via `require()` — the same harness technique as `tests/browser_level_integration.test.js`, extended here with new one-off scenarios (not committed; ephemeral, run from `/tmp` for this audit only). A fictional, privacy-safe weekday commute was used (`cmt_fictional_morning`/`cmt_fictional_evening`, generic names, no real person's schedule). An injected `Date` was used throughout (no reliance on the real system clock).

**This is real executed integration testing of the actual production code paths, not unit-test mocks** — but it is still **not** a real browser (no DOM rendering, no click handlers, no localStorage round-trip across page loads). Manual browser testing remains required and is listed explicitly at the end of this section.

### Reproduction 1 & 2 — Loading + selecting the correct weekday commute
**Result: PASS.** `suggestCommuteId` correctly distinguished a 7:00 AM moment (picks the morning commute) from a 4:30 PM moment (picks the evening commute) using real `recurringDays` arrays, confirmed in this session's earlier integration test run (27/27 passing). No new defect found here.

### Reproduction 3 — Complete two-leg journey calculation
**Result: PASS for DEMO-backed legs, structurally impossible for MOCK-backed legs** (see Phase 3 matrix). Not a bug; a data-availability limit.

### Reproduction 4 — Next train after a missed FIRST leg
**Result: PASS.** Produces a correct, sane departure/arrival delay (confirmed in prior session testing).

### Reproduction 5 — Next train after a missed CONNECTING (second) leg — **FAILS, reproduced live**
```
Input: "Actually, I missed my PATH" at 8:12 AM, morning commute (HBLR 7:56→8:08, PATH 8:17→8:35)
Actual output:
  "Got it — your 8:17 AM PATH from Hoboken Terminal. The next departure is at
   8:30 AM (13 minutes later than planned). You'll arrive at 10:00 AM
   (originally 8:27 AM). Departure is 13 min late, but arrival is 93 min
   late due to transfer wait."
```
A 13-minute-late train producing a 93-minute arrival delay is nonsensical. **Root cause (confirmed by reading the code that produced this exact output):** `handleMissedTrain`'s downstream-recompute block (connection_copilot.js, the `if (commute.legs.length > 1 && nextTrain.arr && selectLegDepartures)` block) is hardcoded to treat `commute.legs[1]` as "the connecting leg to search next," regardless of which leg was *actually* resolved as missed. When the missed leg *is* `legs[1]` (as here), the code nonsensically tries to find "the next PATH departure after this PATH train's own arrival" — searching the same service again from its own endpoint — producing a meaningless number that nonetheless *looks* plausible (a clean-looking time and a clean-looking delay figure). **This is exactly the "plausible but uncertain accuracy" symptom reported.**

### Reproduction 6 — Correcting a missed-train assumption
**Result: Directly caused by the same bug as Reproduction 5.** "Correcting" to the connecting leg (via explicit text or a suggested correction button) routes into the identical broken recompute block. There is no separate "correction" code path — `matchExplicitLegFromText` correctly identifies the *leg*, but the downstream math is wrong for any leg other than 0.

### Reproduction 7 — Recalculating final arrival and arrival delay
**Result: FAILS** for the same reason as 5/6. Additionally reproduced: for a MOCK-only commute, there is no `nextTrain.arr` at all (MOCK departures never carry one — Phase 3), so the recompute block is silently skipped entirely and no arrival delay is ever shown, with no explanation that this is a permanent MOCK limitation rather than a transient gap.

### Reproduction 8 — Dashboard and copilot must produce IDENTICAL journey calculations — **FAILS, reproduced live**
```
Setup: rider boarded the 7:56 AM HBLR, tapped "I'm on this train -> Next leg"
       (activeLegIndex = 1, legBoarded[0] set), now mid-journey on the PATH train at 8:20 AM.

Dashboard's own function, called with the REAL activeLegIndex (1):
  calculateJourneyMetrics(commute, 1, now) -> NULL
  (by design: the dashboard shows no "Your Connection" card once boarded past leg 0)

Copilot, asked "Can I make my connection?" at the SAME real moment:
  "The timing shows 72 minutes late for your connection at Hoboken Terminal.
   This connection isn't feasible with the current schedule."
```
**Root cause (confirmed):** every copilot handler that calls `calculateJourneyMetrics` (7 call sites in `connection_copilot.js`) passes the literal constant `0`, never the real `activeLegIndex`/`legBoarded` session state that the dashboard uses. The copilot is architecturally incapable of knowing the rider has already boarded, except in the one narrow "missed train" path where this was patched earlier this build. **This is the direct, reproduced cause of "the dashboard and copilot have previously disagreed about itinerary data."**

### Additional reproduced findings (not in your original 8, found during this audit)
- **"What's my next commute?"** → parses as `unknown` intent → generic "I'm not sure how to help with that." **Confirmed: no intent category exists for this question at all.** This is a missing feature, not a malfunctioning one.
- **MOCK-only commute, "Can I make my connection?"** → "I don't have an arrival time for PATH at the transfer station **yet**." The word "yet" is misleading — for a MOCK-only leg this is permanent, not pending. Confirmed via `describeMissingTransferData`, which only special-cases `UNAVAILABLE` status, never `MOCK`.
- **`getDataSourceLabel` always reads `legs[0]`'s status** regardless of which leg a card is about — confirmed by code inspection (not separately re-executed, lower priority than the above).
- **`leg.station` fallback never matches the real persisted schema** — confirmed by code inspection; only manifests when `describeService` fails, which real legacy-ID aliasing mostly prevents, so this is a latent, lower-frequency risk rather than an everyday failure.

### What still requires actual manual browser testing (not covered by any Node-level check, executed or unit)
- Visual rendering of the chat panel, cards, and suggestion chips.
- Click-handler behavior for the FAB, send button, and suggestion chips (`app.js:2060-2155`).
- `localStorage` persistence of saved commutes across real page reloads.
- PostHog event capture (`opened_copilot`, `copilot_message_sent`) actually reaching PostHog.
- Any timing/race condition between `renderCountdown()`'s 1-second tick and a chat response arriving.
- The actual on-screen legibility/usability of the responses above (a "93 minutes late" answer might *look* fine to a rider who doesn't do the mental math, even though it's wrong).

None of the above has been verified in this audit or in the 548 automated tests; **do not treat the automated-test count as evidence of browser-level correctness** — that was precisely the premise this reset was called to correct.

---

## PHASE 5 — ASSESSMENT OF THE EXISTING COPILOT

| Area | Verdict | Failure category |
|---|---|---|
| Intent classification | Works for the 6 intents it has; has **zero coverage** for "what's my next commute" and likely other natural phrasings | **D** (faulty/incomplete intent handling) |
| Saved commute context | **Structurally sound** — always reads the same `activeCommuteId`-resolved commute the dashboard uses; the one place it can auto-resolve (`suggestCommuteId`) delegates to the dashboard's own function rather than a parallel one (already fixed this build) | Mostly sound |
| Recurrence handling | **Correct** — uses the real `recurringDays` field (a bug where it checked a non-existent `recurrence` field was found and fixed earlier this build) | Previously **B**, now resolved |
| Conversation state / mid-journey awareness | **Broken.** Hardcodes `activeLegIndex = 0` in every handler except the one missed-train path that was specifically patched. This is the single biggest contributor to dashboard/copilot disagreement. | **E** (incorrect conversational context) |
| Suggested-question actions | Mechanically wired correctly (clicking a suggestion re-sends it as new input) | Sound |
| Correction handling | `matchExplicitLegFromText`/`matchLegFromBoardingProgress` correctly **identify** the corrected leg; the **downstream math after identifying it** is broken for any leg other than 0 | **C** (duplicated/bespoke, under-tested business logic) |
| Schedule retrieval | Correct — reads the same `ScheduleService` the dashboard uses, no separate data source | Sound |
| Connection calculations | Correct **only** for leg-0, DEMO/SCHEDULED-backed journeys; wrong for connecting-leg recompute; honestly (if confusingly) unavailable for MOCK-only legs | **A** + **C** mixed |
| Data-source labels | Mechanism is sound (reuses `legStatus`) but **always checks leg 0**, not the leg actually being discussed | **B** (incorrect mapping) |
| Missing-data responses | Present and non-fabricating (never invents a number), but doesn't distinguish "permanently unsupported by MOCK" from "temporarily unavailable" | **F** (messaging/UI-adjacent issue, not fabrication) |

**Overall:** the architecture's *foundations* (shared `ScheduleService`, shared `calculateJourneyMetrics`, shared `commutePlan`/`suggestCommuteId`) are sound and worth keeping. The **specific failure is that the copilot was built as if the rider is always standing at the start of their journey**, and one feature (missed-train recompute) reinvented journey math instead of reusing/extending the shared engine. This is fixable without a rebuild of the good parts.

---

## PHASE 6 — MINIMUM RELIABLE PRODUCT, RESTATED AGAINST FINDINGS

To reliably do the 7 things listed in your prompt, the product needs:

1. **Retrieve saved weekday commutes** — ✅ already works (`loadCommutes`, `recurringDays`).
2. **Identify the relevant journey based on day AND time** — ✅ already works (`suggestCommuteId`/`commutePlan`), **and this must stay the single source of truth** for "which commute" in both dashboard and copilot (already true).
3. **Retrieve supported schedule information** — ✅ works, but the product must **honestly cap expectations at DEMO/SCHEDULED legs**; MOCK legs cannot support transfer/arrival math and the UI/copilot wording must say so plainly, not "yet."
4. **Calculate transfers and final arrival** — ✅ works for leg-0 DEMO/SCHEDULED journeys via `calculateJourneyMetrics`. **Needs extension**: a version of this calculation that also works honestly when the rider is mid-journey (`activeLegIndex > 0`), instead of silently returning `null`/being ignored.
5. **Find the next eligible departure after a missed train** — ✅ works correctly **only when the missed leg is leg 0**. Must be generalized to any leg index using the *same* leg-aware logic as #4, not a bespoke block.
6. **Recompute the downstream journey** — ❌ currently broken for leg 1+ (Phase 4, Reproduction 5/6/7). This must be rebuilt as a small, general, *shared* function — not copilot-only code — so dashboard and copilot can both use it identically in the future.
7. **Return the SAME verified results to dashboard and copilot** — ❌ currently broken whenever the rider has progressed past leg 0, because the copilot never passes real `activeLegIndex`/`legBoarded` into the shared calculation. This is the most impactful single fix available.

---

## RECOVERY PLAN (FOR YOUR APPROVAL — NOT YET IMPLEMENTED)

### What should remain as-is
- `ScheduleService` and all of `app.js`'s schedule/persistence/recurrence logic (`loadCommutes`, `suggestCommuteId`, `commutePlan`, `selectLegDepartures`) — sound, already shared correctly, already covered by 196 passing schedule-logic tests.
- The intent-parsing mechanism itself (regex-based, deterministic, no LLM) — sound; just needs more coverage, not a different approach.
- The explicit-text-match and boarding-progress leg-resolution signals added earlier this build — sound, correctly identify *which leg*; the problem is strictly downstream of leg identification.
- DEMO/MOCK/SCHEDULED/LIVE labeling mechanism (`legStatus`) — sound; just needs to be checked against the *right* leg and to distinguish MOCK's permanent limitation in user-facing text.

### What should be simplified or removed
- The bespoke "recompute downstream journey" block inside `handleMissedTrain` (connection_copilot.js) should be **removed** and replaced by a call to one small, shared, leg-index-aware function (see below) — not patched in place a third time.
- The `leg.station` fallback should be removed; if `describeService` fails, the response should say so honestly ("I don't recognize this leg's schedule") rather than silently rendering a non-existent field.

### Data dependencies that must be resolved (or explicitly accepted as out of scope)
- **MOCK-only legs cannot support transfer/arrival math, period**, without either (a) upgrading more directions to DEMO data (a product/data decision, not a code fix), or (b) accepting that those commutes will always return "unsupported — MOCK data has no modeled arrival times" and saying so plainly. No code change can produce a real number from data that was never modeled with one.
- No new external data source is needed or recommended. PATH real-time remains correctly deferred per the prior decision.

### Is one shared journey engine feasible?
**Yes, and it already mostly exists** — `calculateJourneyMetrics` + `selectLegDepartures` + `commutePlan` already form it. The missing piece is small: a single function, parameterized by leg index, that both (a) the dashboard could someday call for a mid-journey view and (b) the copilot calls for every handler, instead of hardcoding `0`. This does not require a rebuild — it requires removing the hardcoded `0`s and the bespoke recompute block, and extending `calculateJourneyMetrics` (or a thin wrapper around it) to produce an honest, leg-index-aware result instead of `null` for leg 1+.

### Recommended order (smallest safe steps first)
1. Fix the copilot's leg-index hardcoding: pass the real `activeLegIndex`/`legBoarded` into every `calculateJourneyMetrics` call, and define what an honest answer looks like when the rider is already mid-journey (even if it's "I can't recompute this yet for a leg in progress" — that is at least *true*, unlike the current confident wrong answer).
2. Remove the bespoke downstream-recompute block; replace with a leg-index-aware call into the shared engine, used identically regardless of which leg was missed.
3. Fix `getDataSourceLabel` to check the leg actually being discussed, not always `legs[0]`.
4. Fix `describeMissingTransferData` (and the missed-train "no departures" message) to explicitly say "MOCK data does not include arrival times" when that's the real reason, instead of implying a transient gap.
5. Remove the `leg.station` fallback; fail honestly instead.
6. Add the missing "what's my next commute" intent as a thin read of `suggestCommuteId` + `commutePlan`, reusing existing functions — no new calculation logic.
7. Only after 1–6: manual browser verification of every acceptance test below, with screenshots/notes, before considering merge.

### What should be deferred
- Any new conversational capability beyond the 7 intents already listed.
- Any UI redesign.
- Any PATH/HBLR real-time integration (unchanged from the prior decision).
- Expanding MOCK legs' data model to carry arrival times (a larger data-modeling project, not a quick fix) — unless you decide the evening/reverse directions should simply be upgraded to DEMO data, which is a smaller, more contained change.

---

## 5–8 END-TO-END ACCEPTANCE TESTS (real app data/flow, not isolated utilities)

These describe complete user journeys. Each must be verified against the **real, unmodified app.js/connection_copilot.js with the real committed schedule files**, with an injected clock, using a fictional weekday commute — and ultimately also confirmed in a real browser before merge.

1. **Save a fictional Mon–Fri two-leg morning commute (DEMO-backed legs) → ask "Can I make my connection?" before departure → dashboard's "Your Connection" card and the copilot's answer show the identical transfer minutes and comfortable/tight status.**
2. **Advance the rider past leg 0 (simulate tapping "I'm on this train → Next leg") → ask "Can I make my connection?" again → the copilot's answer must not contradict what the dashboard shows at that same moment** (either both say nothing new is computable, or both reflect the same real mid-journey state — never a confident wrong answer while the dashboard shows nothing).
3. **At a time shortly after the planned first-leg departure, ask "I missed my train" → verify the next real HBLR departure and a plausible (sanity-checked: delay-at-arrival should be within a reasonable range of delay-at-departure, not off by an order of magnitude) recomputed final arrival.**
4. **Ask "Actually, I missed my PATH" (the connecting leg) in the same session → verify the recomputed arrival delay is sane relative to the departure delay** (this is the test that currently fails — 93 min arrival delay for a 13 min departure delay — and must pass before this is considered fixed).
5. **Save a fictional Mon–Fri evening commute using the real MOCK-only reverse-direction services → ask "Can I make my connection?" → verify the response explicitly and correctly states that MOCK data has no modeled arrival time (not a generic "missing ... yet"), and that no number is fabricated.**
6. **Ask "What's my next commute?" at a fictional weekday morning time with two saved commutes (one morning, one evening) → verify a correct, non-"unknown" answer naming the right one** (currently fails outright — this intent doesn't exist).
7. **On a Saturday, with only weekday commutes saved, ask any missed-train question → verify the existing "Monday–Friday only" scope message still appears** (regression guard for already-correct behavior).
8. **In an actual browser: save a commute via the real onboarding UI, reload the page, open the chat, and ask any of the above — confirm the persisted `localStorage` commute is the one the copilot reasons about**, closing the gap between this audit's sandboxed-but-real-code testing and true browser behavior.

---

## RISKS, LIMITATIONS, AND UNRESOLVED DEPENDENCIES

- This audit's Phase 4 reproductions used a Node `vm` sandbox around the real `app.js`/`connection_copilot.js`, which is strong evidence of *logic* correctness but is **not** a substitute for real browser testing (no DOM, no click handlers, no real `localStorage`, no PostHog). Acceptance test 8 above exists specifically to close that gap and has not yet been run.
- The MOCK-data limitation (no arrival times) is a genuine product/data constraint, not something any amount of copilot code can fix. A decision is needed on whether evening/reverse-direction commutes should be upgraded to DEMO data, or whether "transfer math unsupported for this leg" is an acceptable permanent state for the MVP.
- `build5-connection-copilot` is now backed up on `origin`, but **still unmerged**; nothing in this audit changes that status.
- No fixes have been implemented. All line/function references above are accurate as of commit `4b42892` on `build5-connection-copilot` and will shift if that branch changes before a recovery plan is approved and executed.

---

**Awaiting your approval of the recovery plan before any implementation begins.**
