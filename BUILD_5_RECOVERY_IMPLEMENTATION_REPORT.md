# LINKWISE — BUILD 5 RECOVERY IMPLEMENTATION REPORT

**Branch:** `build5-connection-copilot` (unmerged, not deployed)
**Commit:** `bd22819`
**Status:** Implementation + validation complete. **Stopped per Priority 7 — awaiting manual browser approval before merge/deploy.**

---

## 1. WHAT CHANGED

All changes are confined to `docs/app/connection_copilot.js` (the core fixes), a small, required addition to `docs/app/app.js` (rendering the one new card type), and tests. **No data files, persistence logic, or localStorage schema were touched.**

| Priority | Change |
|---|---|
| **1 — Leg handling** | `handleMissedTrain`'s downstream-recompute block generalized from a hardcoded `commute.legs[1]` to `commute.legs[legIndex + 1]`, with bounds checking. When the missed leg is the *last* leg, the next train's own arrival becomes the new final arrival directly — no bogus re-search of the same leg. |
| **2 — Real journey context** | New `resolveRealActiveLegIndex()` reads the real `activeLegIndex`/`legBoarded` session state (already wired from `app.js`) instead of every handler hardcoding `calculateJourneyMetrics(commute, 0, now)`. Three handlers (`handleTransferFeasibility`, `handleArrivalTime`, `handleTransferBuffer`) now honestly defer once the rider has boarded past leg 0, matching the dashboard's own behavior instead of silently re-answering as if the journey hadn't started. **No new journey engine was added** — only `ScheduleService`, `calculateJourneyMetrics`, `commutePlan`, and `suggestCommuteId` are used, exactly as instructed. |
| **3 — Honest missing-data messaging** | `describeMissingTransferData`, `handleArrivalTime`'s no-data branch, and the missed-train "no departures" message now explicitly say MOCK data has **no modeled arrival time, ever** ("this isn't a temporary gap") instead of implying a transient "not yet available" state. A new `downstreamDataNote` explains when a downstream recompute can't happen because the relevant leg's data is MOCK. No number is ever fabricated — only wording changed. |
| **4 — Real schema references** | Removed every `leg.station` / `commute.legs[i].station` fallback (confirmed the real persisted schema never has this field — only `{serviceId, preferredTime}`). Replaced with an early, honest failure when a service id can't be resolved at all. `getDataSourceLabel(commute, deps, legIndices)` now takes the specific leg(s) a response concerns and returns the *worst* (least certain) status among them, instead of always reading `legs[0]`. |
| **5 — "What's my next commute?"** | New `next_commute` intent + `handleNextCommute()`, built entirely from the existing `suggestCommuteId()`/`commutePlan()` — no new selection algorithm. Correctly answers any day of the week (not weekday-gated, since the question is "what's coming up," which can legitimately be days away). A minimal new card-render branch was added to `app.js` (`renderCard`) so the response actually displays — this is the one small, necessary UI addition, not a redesign. |
| **6 — End-to-end validation** | New `tests/build5_recovery_acceptance.test.js`: the 8 acceptance tests, executed against the **real, unmodified** `app.js` (Node `vm` sandbox) + **real, unmodified** `connection_copilot.js` + **real committed** schedule JSON. 25/25 passing. |
| **7 — Manual review gate** | All work committed to `build5-connection-copilot` only. Not merged, not deployed. |

---

## 2. REPRODUCED BUGS — CONFIRMED FIXED

| Audit finding | Before (reproduced) | After (reproduced) |
|---|---|---|
| Missed-train recompute hardcoded to `legs[1]` | "Got it — your 8:17 AM PATH... **arrival is 93 min late** due to transfer wait" (for a 13-min-late train) | "Got it — your 8:17 AM PATH... **arrival delay 13 min**" — matches the departure delay exactly, since PATH is the last leg |
| Copilot ignores real `activeLegIndex` | Mid-journey (dashboard shows nothing), copilot confidently said "**isn't feasible**" | Copilot now says "**You're already partway through this journey, so I can't recalculate...**" — agrees with the dashboard's silence |
| MOCK legs described as transiently missing | "I don't have an arrival time for PATH ... **yet**" | "PATH uses illustrative MOCK data, which doesn't include arrival times ... **this isn't a temporary gap — MOCK legs never have this information**" |
| "What's my next commute?" unsupported | Parsed as `unknown` → generic non-answer | Parsed as `next_commute` → "Your next commute is **Fictional Morning Commute**, boarding **7:56 AM** today." |

All four were re-verified with the exact same executed-code method used in the audit (real `app.js` in a `vm` sandbox + real schedule JSON + injected clock), not just read by inspection.

---

## 3. EIGHT ACCEPTANCE TEST RESULTS

Run via `node tests/build5_recovery_acceptance.test.js` — **25/25 passing**, against real runtime code and real committed `mock_schedule.json`/`demo_schedule.json`, using a privacy-safe fictional commute and an injected clock (never the real system clock):

1. **Dashboard/copilot identical transfer numbers** ✅ — `transferMin` and comfortable/tight status match exactly (same underlying `calculateJourneyMetrics()` call).
2. **Mid-journey consistency** ✅ — dashboard shows nothing past leg 0; copilot now defers honestly instead of confidently claiming infeasibility.
3. **Missed first leg → sane recompute** ✅ — real HBLR departure, departure delay 12 min, arrival delay consistent.
4. **Corrected to connecting leg → sane recompute** ✅ — the exact regression scenario (13-min PATH delay) now produces a 13-min arrival delay, not 93.
5. **MOCK-only evening commute → honest permanent-limitation message** ✅ — names MOCK explicitly, never says "yet," never fabricates a number.
6. **"What's my next commute?"** ✅ — recognized intent, correct commute named, reuses `suggestCommuteId`.
7. **Weekend scope message (regression guard)** ✅ — unaffected, still correct.
8. **Data-source label reflects the actual leg discussed** ✅ — present and honest for the corrected PATH leg.

---

## 4. FULL REGRESSION SUITE

```
Schedule Logic:              196/196
Build Schedules:               31/31
Privacy Regression:            31/31
Final Validation:               61/61
Journey Metrics:                12/12
Persistence:                    30/30
Connection Copilot:             97/97
Missed Train Logic:             27/27
Context-Aware Inference:        40/40   (was 36 — strengthened the one
                                          existing test that exercised
                                          the bug but never checked the
                                          math; +4 assertions)
Browser-Level Integration:      27/27
Build 5 Recovery Acceptance:    25/25   (new, per Priority 6)
──────────────────────────────────────
TOTAL:                         577/577  (100%)
```

`node --check` passes on both modified application files. `git diff --stat` confirms the change is confined to `docs/app/app.js` (+14 lines, one render branch), `docs/app/connection_copilot.js` (the fixes), and tests — **no data files, persistence functions, or localStorage keys were touched.**

---

## 5. REMAINING GENUINE DATA LIMITATIONS (NOT FIXABLE BY CODE)

- **MOCK-only legs (the real evening/reverse-direction services — `path_9th_to_hoboken`, `hblr_hoboken_to_hblr_port_imperial`) permanently cannot support transfer or final-arrival math.** They were never modeled with arrival times. The app now says so honestly instead of implying a temporary gap, but no code change can produce a number from data that doesn't exist. Upgrading these directions to DEMO data (as already done for the morning direction) would be a data/product decision, not a code fix, and was explicitly out of scope for this recovery.
- **The real committed DEMO schedule has large intentional gaps** (e.g., HBLR jumps from 8:08 AM to 9:30 AM; this is real, deliberate demo data, not a bug) — a "missed train" question asked right before such a gap will honestly report a large delay, because that's what the real schedule shows.
- PATH/HBLR/MTA real-time integration remains correctly out of scope, per the earlier decision; not reopened.

---

## 6. EXACT MANUAL BROWSER TESTING STEPS

```bash
cd docs/app
python3 -m http.server 8000
# open http://localhost:8000/ in a real browser
```

1. **Create a fictional morning commute:** Port Imperial (HBLR) → Hoboken → 33rd Street (PATH), Mon–Fri, next-available mode.
2. **Create a fictional evening commute:** 9th Street (PATH) → Hoboken → Port Imperial (HBLR), Mon–Fri, next-available mode.
3. **Before departure:** ask the chat "Can I make my connection?" and compare the transfer minutes/comfort wording to the dashboard's "Your Connection" card — must match exactly.
4. **Board the first leg** (tap "I'm on this train → Next leg"), then ask "Can I make my connection?" again — the dashboard should show no connection card at this point, and the copilot's reply should say it can't recalculate from the start (never a confident wrong claim).
5. **Shortly after the planned first-leg departure**, ask "I missed my train" — confirm the next real departure and a plausible (not wildly disproportionate) recomputed arrival delay.
6. **Ask "Actually, I missed my PATH"** in the same session — confirm it switches to the PATH leg and shows a sane arrival delay (this is the specific regression fixed in this recovery — watch for any arrival delay far larger than the departure delay, which would indicate the fix didn't take).
7. **Switch to the evening commute**, ask "Can I make my connection?" — confirm the response explicitly says MOCK data has no modeled arrival time (not "yet"), and no numbers are shown.
8. **Ask "What's my next commute?"** on any day (including a weekend) — confirm it names the correct upcoming commute and boarding time.
9. **Check DevTools → Console** throughout for any errors.
10. **Reload the page** and confirm your saved commutes and their names/recurrence persisted correctly (persistence code was not touched, but this confirms nothing regressed).

---

## DELIVERY CONFIRMATION

- ❌ No generative AI model added.
- ❌ No new external transit APIs added.
- ❌ No new backend added.
- ❌ No major UI redesign (one minimal card-render branch added, required for the one new approved intent).
- ❌ No unrelated features added.
- ✅ All privacy fixes preserved — confirmed no data files, persistence functions, or localStorage schema touched.
- ✅ All saved user commutes unaffected — confirmed via `git diff --name-only`.
- ✅ Stopped on `build5-connection-copilot`, not merged, not deployed.

**Awaiting your manual browser review before any merge/deploy decision.**
