# BUILD 5 — COPILOT DATA INTEGRATION CORRECTNESS FIX

**Date:** December 2, 2026
**Branch:** build5-connection-copilot
**Status:** ✅ Fixed & tested. Not merged, not deployed.

This addresses Priority 3 from the PATH investigation decision: fix the
existing copilot data integration before any further PATH real-time work.

---

## BUGS FOUND AND FIXED

### 1. Commute selection used a separate, parallel algorithm from the dashboard

**Before:** `connection_copilot.js` had its own `resolveRelevantCommutes()` /
time-of-day heuristic for picking "the relevant commute" when no commute was
explicitly active. This duplicated — and could disagree with — the
dashboard's own `suggestCommuteId()` in `app.js`.

**Fix:** Commute selection now **always delegates** to the exact same
`suggestCommuteId(now)` function the dashboard uses (passed in as a
dependency). The copilot no longer maintains any independent notion of
"which commute is relevant right now." This structurally guarantees
dashboard/chat agreement instead of relying on coincidence.

### 2. Weekday-recurrence check used the wrong field name — never matched real data

**Before:** `isScheduledToday()` checked `commute.recurrence` (an array of
day-name strings like `'monday'`), a field that **does not exist** in the
real app data model. The real field, used everywhere in `app.js`, is
`commute.recurringDays` — an array of day-of-week **numbers** (0–6). This
meant the copilot's weekday-recurrence filter silently matched **zero**
real saved commutes; it only ever worked against the test file's own
(incorrectly-modeled) mocks.

**Fix:** Removed `isScheduledToday()`/`resolveRelevantCommutes()` entirely.
Since commute selection now delegates to `suggestCommuteId()` (which
correctly uses `recurringDays` via `commutePlan()`, already covered by 196
passing schedule-logic tests), this bug class is eliminated rather than
patched.

### 3. Qualitative "comfortable/tight" labels were re-derived with duplicated magic numbers

**Before:** `handleTransferFeasibility()` and `handleTransferBuffer()` each
independently recomputed comfort level using hardcoded `>= 7` / `>= 4`
thresholds, instead of reading the `comfortable`/`tight` booleans
`calculateJourneyMetrics()` (the dashboard's own function) already
computed. If `RECOMMENDED_COMFORT_MIN`/`MIN_TRANSFER_BUFFER_MIN` ever
changed in `app.js`, the copilot's wording could silently contradict the
dashboard's badge.

**Fix:** Both handlers now read `metrics.comfortable` / `metrics.tight`
directly. The two can no longer disagree, by construction.

### 4. Falsy-zero bug: an exact 0-minute transfer was reported as "missing data"

**Before:** `if (!metrics.transferMin || !metrics.transferStation)` — in
JavaScript, `0` is falsy, so a genuine (if very tight) 0-minute transfer was
incorrectly treated as "I don't have complete transfer timing," hiding a
real answer.

**Fix:** Changed to `metrics.transferMin == null`, which only trips on
actual missing data (`null`/`undefined`), not the real value `0`.

### 5. Missing-data messages were generic, not specific

**Before:** "I can't calculate transfer timing right now" / "I don't have
complete transfer information for this journey" — gave no indication of
*which* leg or *why*.

**Fix:** Added `describeMissingTransferData()` and per-handler logic that
names the specific leg (first or second), its operator name, and its
`legStatus()` (e.g. **UNAVAILABLE**) when that's the reason data is
missing. Applied to `handleTransferFeasibility`, `handleTransferBuffer`,
`handleArrivalTime`, and the missed-train "no further departures" case.

### 6. "Actually, I missed my PATH" didn't actually work end-to-end

**Before:** The correction-suggestion buttons existed in the UI and the
intent parser recognized the sentence, but `handleMissedTrain()` had no way
to read *which* operator the rider named — it only ever used time-proximity
guessing, so clicking "Actually, I missed my PATH" could still land back on
the wrong leg.

**Fix:**
- `parseIntent()` now returns the raw normalized text (`rawText`) alongside
  the intent.
- New `matchExplicitLegFromText(commute, rawText, deps)` scans the
  commute's legs for an explicit operator mention (`"path"`, `"hblr"`,
  `"light rail"`, `"hudson-bergen"`, etc.) and resolves directly to that leg
  — but only when **exactly one** leg matches (otherwise it's ambiguous and
  falls through to the next signal).
- This is checked **before** proximity guessing, so an explicit statement
  always wins over a guess.

### 7. Confirmed boarding progress was not used at all

**Before:** The app already tracks `activeLegIndex` and `legBoarded[]`
(written by the dashboard's "I'm on this train → Next leg" button), but the
copilot never looked at this signal — "I missed my train" always fell back
to pure time-proximity guessing, even when the rider had already confirmed
exactly where they were in the journey.

**Fix:** New `matchLegFromBoardingProgress()` uses this session state
(only for the currently active commute, since it has no meaning for a
different commute): if the rider already confirmed boarding the leg in
focus, the missed train is the **next** leg; otherwise it's the leg
currently in focus. This signal is checked before falling back to
proximity scoring.

### 8. Confidence phrasing didn't match actual certainty

**Before:** Every auto-inferred answer said "**Assuming** you missed
your…" — even when the leg was known for certain (explicit text match or
confirmed boarding progress), which is misleadingly hedgy.

**Fix:** The lead-in now reflects the actual signal strength: "**Got it** —
your…" for explicit-text-match or boarding-progress (both are known facts,
not assumptions), and "**Assuming** you missed your…" only for the genuine
time-proximity guess, with an easy correction path offered either way.

---

## SIGNAL PRIORITY (final design)

For "I missed my train" with no single obvious answer, leg selection now
uses, in order:

1. **Explicit operator name in the rider's text** ("I missed my PATH")
2. **Confirmed boarding progress** (`activeLegIndex` / `legBoarded`)
3. **Time-proximity inference** (fallback; may ask for clarification if two
   legs are genuinely close in time — within a 10-minute confidence margin)

Commute selection (which saved commute) is **never** re-derived by the
copilot — it always matches the dashboard via `suggestCommuteId()`, except
when an explicit active commute is passed in (which also always wins, so
the chat never silently swaps away from what's on screen).

---

## PRODUCT SCOPE (unchanged, reconfirmed)

Automatic inference remains Monday–Friday only. On Saturday/Sunday:

> "Automatic commute assistance currently supports Monday–Friday journeys."

Saved weekend commutes are **not affected** — they remain fully visible and
editable in "My Commutes"; only the copilot's *automatic* inference is
scoped to weekdays.

---

## DATA INTEGRITY (unchanged, reconfirmed)

- Every number shown (departure, arrival, transfer minutes, delay) comes
  from the same `ScheduleService` / `calculateJourneyMetrics()` /
  `commutePlan()` functions the rest of the app already uses and tests
  (196 passing schedule-logic tests cover these).
- No fallback path invents a time, a platform, or a transfer window. When
  data is unavailable, the response says so specifically (see fix #5) and
  returns no card rather than a guessed one.
- DEMO/SCHEDULED/LIVE/UNAVAILABLE labels come from the existing
  `legStatus()`/`getDataSourceLabel()` — the copilot never assigns its own
  label.

---

## FILES CHANGED

1. **`docs/app/connection_copilot.js`** — Removed broken/duplicated
   resolution logic; added `getLegScheduledDeparture`,
   `matchExplicitLegFromText`, `matchLegFromBoardingProgress`,
   `inferMissedLegByProximity`, `describeMissingTransferData`; rewrote
   `resolveMissedTrainContext` and `handleMissedTrain`; fixed the
   falsy-zero bug and threshold duplication in `handleTransferFeasibility`
   / `handleTransferBuffer`; added specific missing-data messaging to
   `handleArrivalTime`.
2. **`docs/app/app.js`** — Chat now passes `suggestCommuteId`,
   `activeCommuteId`, `activeLegIndex`, `legBoarded` into the copilot's
   dependency object.
3. **`tests/context_aware_inference.test.js`** — Rewritten: uses the real
   `recurringDays` field (not the invented `recurrence`), injects a
   `suggestCommuteId` mock mirroring the dashboard's own algorithm, and
   adds new scenarios for explicit-text-match, boarding-progress, and a
   genuinely ambiguous (not just "far apart") low-confidence case.
4. **`tests/missed_train_logic.test.js`**, **`tests/connection_copilot.test.js`**
   — Minor signature updates (`selectLegDepartures` destructure fix) plus
   10 new regression tests for dashboard agreement, the zero-minute bug,
   specific missing-data messages, and no-fabrication on an empty schedule.
5. **`BUILD_5_COPILOT_DATA_INTEGRATION_FIX.md`** (this file).

---

## TEST RESULTS

```
Schedule Logic:              196/196
Build Schedules:               31/31
Privacy Regression:            31/31
Final Validation:              61/61
Journey Metrics:                12/12
Persistence:                    30/30
Connection Copilot:            97/97   (was 87, +10 new regression tests)
Missed Train Logic:            27/27
Context-Aware Inference:       36/36   (rewritten, was 28, now covers
                                         explicit-text, boarding-progress,
                                         and genuine ambiguity)
─────────────────────────────────────
TOTAL:                        521/521  (100%)
```

`node --check` passes on both modified files.

---

## KNOWN LIMITATIONS (honest, unchanged)

- Platform/track info remains UNAVAILABLE (never fabricated).
- Operator-name text matching recognizes PATH, HBLR, and the alias "light
  rail" / "Hudson-Bergen" — an unrecognized phrasing still falls back to
  boarding-progress or proximity inference, which may ask for
  clarification.
- Boarding-progress inference only applies to the currently active
  commute's session state; it has no effect when the rider asks about a
  different (auto-suggested) commute.
- Automatic inference is Monday–Friday only, by product decision.

---

## NOT DONE (per instructions)

- No PATH real-time backend/proxy added.
- No merge to main.
- No deploy.
