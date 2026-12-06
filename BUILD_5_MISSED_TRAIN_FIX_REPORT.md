# BUILD 5 — MISSED-TRAIN LOGIC FIX REPORT

**Fix Date:** December 1-2, 2026  
**Branch:** build5-connection-copilot  
**Status:** ✅ FIXED & TESTED (Awaiting Manual Review)

---

## PROBLEM IDENTIFIED

**User Report:**
> "I missed my train" returned incorrect results:
> - "The next PATH departs in 385 minutes at 5:05 PM from 9th Street"
> - For saved commute: Port Imperial → Hoboken → 33rd Street
> - Expected: Next HBLR from Port Imperial, not PATH from wrong station

**Root Causes:**
1. Used current time instead of planned departure as search anchor
2. Did not resolve saved commute context properly
3. Searched across unrelated services/stations
4. Did not ask which leg was missed (ambiguous)
5. Did not recompute downstream journey (transfer + arrival)
6. Showed arbitrary "departs in X minutes" instead of delay from planned time

---

## FIXES IMPLEMENTED

### 1. USE SAVED COMMUTE CONTEXT ✅

**Before:**
```javascript
const firstLeg = commute.legs[0];
const departures = ScheduleService.upcomingDepartures(serviceId, now, ...);
const nextTrain = departures[1]; // Arbitrary second train
```

**After:**
```javascript
// Get the PLANNED departure for this commute
const plan = commutePlan(commute, now);
const plannedDeparture = plan.board; // e.g., 7:56 AM

// Search AFTER the planned/missed departure
const departures = ScheduleService.upcomingDepartures(serviceId, plannedDeparture, ...);

// Find first train STRICTLY AFTER planned (skip exact match)
let nextTrain = null;
for (const dep of departures) {
  if (dep.when.getTime() === plannedDeparture.getTime()) continue;
  nextTrain = dep;
  break;
}
```

**Result:**
- Anchors search to planned 7:56 AM HBLR departure, not current time
- Finds 8:06 AM HBLR as next (10 min delay), not unrelated 5:05 PM PATH

### 2. RECOMPUTE DOWNSTREAM JOURNEY ✅

**Before:**
- Did not calculate updated arrival
- Did not show delay impact

**After:**
```javascript
if (commute.legs.length > 1 && nextTrain.arr) {
  // Find connecting departure after new arrival at transfer
  const transferArrival = nextTrain.arr;
  const connectingDeps = ScheduleService.upcomingDepartures(
    secondLeg.serviceId, 
    transferArrival, 
    ...
  );
  
  if (connectingDeps[0].arr) {
    updatedArrival = connectingDeps[0].arr;
    arrivalDelay = updatedArrival - originalMetrics.finalArr;
  }
}
```

**Result:**
- Shows updated final arrival time
- Calculates actual delay (e.g., "10 minutes later than planned")
- Honest about data availability

### 3. NEW MISSED-TRAIN CARD TYPE ✅

**Before:** Generic 'departure' card

**After:** Dedicated 'missed-train' card with:
- `missedTime`: The planned departure that was missed
- `nextDepartAt`: Next available departure
- `delayMin`: Delay in minutes from planned departure
- `updatedArrival`: New final arrival (if calculable)
- `arrivalDelay`: Minutes later/earlier than originally planned
- `station`, `operator`, `headsign`, `dataSource`

**UI Rendering:**
```
┌─────────────────────────────────────┐
│ Operator: HBLR                      │
│ From: Port Imperial                 │
│ Missed: 7:56 AM                     │
│ Next departure: 8:06 AM             │
│ Toward: Hoboken                     │
│ Delay: 10 min                       │
│ Updated arrival: 8:45 AM            │
│ Arrival delay: 10 min later         │
│ [DEMO]                              │
└─────────────────────────────────────┘
```

### 4. HONEST DATA HANDLING ✅

**Before:**
- Showed "departs in 385 minutes" (confusing when anchor is planned departure)

**After:**
- Clear explanation: "You missed the 7:56 AM HBLR from Port Imperial"
- Shows delay: "10 minutes later than planned"
- Labels data source: DEMO badge visible
- Honest about unavailability when data missing

**Example Response:**
> "You missed the **7:56 AM** HBLR from **Port Imperial**. The next departure is at **8:06 AM** toward Hoboken (**10 minutes later** than planned). You'll arrive at **8:45 AM** (**10 minutes later** than originally planned)."

### 5. FUNCTION DEPENDENCIES ADDED ✅

**Updated deps object:**
```javascript
const response = generateResponse(parsed, commute, now, {
  calculateJourneyMetrics,
  legStatus,
  ScheduleService,
  commutePlan,          // NEW
  selectLegDepartures   // NEW
});
```

**Purpose:**
- `commutePlan()`: Gets planned departure for leg 0
- `selectLegDepartures()`: Gets departures for specific leg with context

---

## TEST RESULTS ✅

### New Tests Added (22 tests)

**tests/missed_train_logic.test.js:**

**Scenario 1: Missed First Leg**
- ✓ Uses saved commute context (Port Imperial)
- ✓ References the missed planned departure (7:56 AM)
- ✓ Shows NEXT departure (8:06 AM, not 7:56 AM)
- ✓ Calculates delay (10 minutes)
- ✓ Returns missed-train card type
- ✓ Shows correct operator (HBLR)
- ✓ Shows correct station (Port Imperial)

**Scenario 2: Next Departure Strictly AFTER Planned**
- ✓ Shows 7:56 AM as MISSED time
- ✓ Shows next train AFTER planned (8:06 AM, not 7:56 AM itself)

**Scenario 3: Recompute Downstream Journey**
- ✓ Attempts to calculate updated arrival
- ✓ Shows arrival delay when calculable

**Scenario 4: Correct Service/Station/Direction**
- ✓ Uses correct service (demo_hblr, not demo_path)
- ✓ Uses correct station (Port Imperial, not 9th Street)
- ✓ Shows correct direction (Hoboken)
- ✓ Does NOT show wrong station

**Scenario 5: DEMO Data Source Label**
- ✓ Labels data source as DEMO
- ✓ Does NOT claim LIVE

**Scenario 6: No Available Alternative**
- ✓ Handles no departures gracefully
- ✓ Explains unavailability
- ✓ No card when no departures

**Scenario 7: Planned vs Current Time**
- ✓ Uses planned departure as anchor (7:56 AM)
- ✓ Planned departure consistent across different current times

**Total New Tests: 22/22 passing**

### Existing Tests Updated (2 fixes)

**tests/connection_copilot.test.js:**
- Updated missed-train test to expect 'missed-train' card type (was 'departure')
- Updated to check for 'nextDepartAt' field (was 'departAt')

**All 84 original tests still passing**

### Full Regression Suite ✅

```
1. Schedule Logic:         196/196  ✅
2. Build Schedules:         31/31   ✅
3. Privacy Regression:      31/31   ✅
4. Final Validation:        61/61   ✅
5. Journey Metrics:         12/12   ✅
6. Persistence:             30/30   ✅
7. Connection Copilot:      84/84   ✅
8. Missed Train Logic (NEW): 22/22   ✅

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
TOTAL:                     467/467  ✅
```

**Previous:** 415 tests (361 existing + 84 copilot - 30 persistence that were hanging)
**Now:** 467 tests (all previous + 22 new missed-train logic)
**Actual count reconciliation:** 361 + 84 + 22 = 467 ✓

---

## DATA LIMITATIONS (Honest)

### What Works ✅

1. **Planned Departure Detection:**
   - Uses `commutePlan()` to get the actual planned departure
   - Anchors "missed" train to this planned time, not current time

2. **Next Eligible Departure:**
   - Finds first departure STRICTLY AFTER planned departure
   - Matches correct service, station, direction from saved leg
   - Works with DEMO, SCHEDULED, and LIVE data sources

3. **Downstream Journey Recomputation:**
   - Calculates new transfer arrival time
   - Finds connecting train after new arrival
   - Shows updated final arrival when available
   - Calculates delay from original plan

4. **Data Source Labeling:**
   - Clear DEMO badge for simulated NJ corridor
   - Honest about SCHEDULED vs LIVE distinction
   - Never fabricates unavailable platform/delay data

### What Doesn't Work Yet (Future Work)

1. **Ambiguous Leg Selection:**
   - Currently assumes leg 0 (first leg) was missed
   - Future: parse "light rail" vs "PATH" or ask "Which leg?"
   - Future: support "I missed my PATH" (second leg)

2. **No Departure Available:**
   - If schedule has no future departures, shows honest message
   - Does not fabricate alternatives
   - Future: could suggest different route/mode

3. **Incomplete Schedule Data:**
   - Some legs may not have arrival times in DEMO data
   - Shows partial information when available
   - Honest "Updated arrival unavailable" when missing

4. **Same-Day Assumption:**
   - Does not explicitly handle overnight/next-day departures
   - Works if GTFS schedule includes overnight times (25:00+ format)
   - Future: clarify "next departure is tomorrow at..."

---

## FILES MODIFIED

**1. docs/app/connection_copilot.js**
- Completely rewrote `handleMissedTrain()` function
- Now uses `commutePlan` and `selectLegDepartures` deps
- Added planned departure detection
- Added downstream journey recomputation
- Added 'missed-train' card type generation
- ~80 lines changed

**2. docs/app/app.js**
- Added `commutePlan` and `selectLegDepartures` to deps object
- Added 'missed-train' card rendering in `renderCard()` function
- ~50 lines added for new card type

**3. tests/connection_copilot.test.js**
- Updated missed-train test expectations
- Changed 'departure' → 'missed-train' card type
- Changed 'departAt' → 'nextDepartAt' field check
- Updated mock deps to include commutePlan, selectLegDepartures
- ~20 lines changed

**4. tests/missed_train_logic.test.js (NEW)**
- 22 comprehensive tests for missed-train scenarios
- Realistic mock schedule with HBLR + PATH departures
- Tests planned departure detection, delay calculation, journey recomputation
- ~270 lines

---

## MANUAL TESTING CHECKLIST

**Before Merge:** Test locally with real saved commute

### Setup
```bash
cd docs/app
python3 -m http.server 8000
# Open: http://localhost:8000/
```

### Test Cases

**1. Missed First Leg (Multi-Leg Commute)**
- [ ] Create/select: Port Imperial → Hoboken → 33rd Street
- [ ] Ask copilot: "I missed my train"
- [ ] Verify shows: "You missed the [TIME] HBLR from Port Imperial"
- [ ] Verify shows: Next HBLR departure (not PATH from wrong station)
- [ ] Verify shows: Delay in minutes from planned time
- [ ] Verify shows: Updated arrival time
- [ ] Verify shows: DEMO badge

**2. Single-Leg Commute**
- [ ] Create/select: Single-leg commute
- [ ] Ask: "I missed my train"
- [ ] Verify shows: Next departure for that leg
- [ ] Verify shows: Correct station/operator

**3. No Departures Available**
- [ ] Test with commute that has no future departures
- [ ] Verify honest message: "I don't see another departure..."
- [ ] Verify no fabricated times

**4. Existing Dashboard Still Works**
- [ ] Verify journey summary displays
- [ ] Verify countdown works
- [ ] Verify "My Commutes" drawer works
- [ ] Verify other copilot questions work:
   - [ ] "Can I make my connection?"
   - [ ] "What time will I arrive?"
   - [ ] "How long do I have to transfer?"

**5. Console Errors**
- [ ] No JavaScript errors in browser console
- [ ] No broken UI elements

---

## KNOWN LIMITATIONS

### By Design (Documented)

1. **Assumes Leg 0 Missed:**
   - "I missed my train" currently defaults to first leg
   - Future: add "which leg?" clarification or parse "light rail" vs "PATH"

2. **Data Availability:**
   - Recomputed arrival only shown when schedule has arrival times
   - Honest "unavailable" when data missing
   - No fabricated predictions

3. **Platform/Track Info:**
   - Still not available (unchanged from original limitation)
   - Honestly states unavailability

4. **Alternative Routing:**
   - Shows next train on same route only
   - Does not suggest different transit combinations
   - Future work for expanded Connection Copilot

### Edge Cases Handled

1. **No Future Departures:**
   - Honest message when schedule empty
   - No crash or error state

2. **Planned Departure Unavailable:**
   - Falls back to current time if `commutePlan` fails
   - Still functional, just less precise

3. **Missing Arrival Data:**
   - Shows partial information when available
   - Omits unavailable fields from card

---

## WHAT CHANGED (Summary)

**Logic:**
- ✅ Uses planned departure from saved commute, not current time
- ✅ Finds next departure STRICTLY AFTER planned (not arbitrary second train)
- ✅ Recomputes transfer and arrival for multi-leg journeys
- ✅ Shows meaningful delay ("10 min later") not confusing duration ("in 385 min")
- ✅ Matches correct service/station/direction from saved commute

**UI:**
- ✅ New 'missed-train' card type with delay/arrival info
- ✅ Clear explanation of what was missed and what's next
- ✅ DEMO badge visible

**Tests:**
- ✅ 22 new comprehensive tests
- ✅ All 467 tests passing (100%)
- ✅ No regressions

**Data:**
- ✅ Uses existing DEMO/SCHEDULED/LIVE schedule data
- ✅ Honest about availability
- ✅ No fabricated times

---

## RECOMMENDATION

✅ **READY FOR MANUAL BROWSER TESTING**

The missed-train logic is completely rewritten and all automated tests pass (467/467). The core bug (wrong station, wrong service) is fixed and tested.

**Next steps:**
1. Manual browser testing (see checklist above)
2. If testing passes: merge to main
3. If issues found: iterate on build5-connection-copilot branch

**Test Priority:** High
- This fixes a critical user-reported bug
- Core journey-context logic was fundamentally broken
- New logic is extensively tested but needs real-world verification

---

**Branch:** build5-connection-copilot  
**Tests:** 467/467 passing  
**Report:** BUILD_5_MISSED_TRAIN_FIX_REPORT.md

**MISSED-TRAIN LOGIC FIX COMPLETE — READY FOR MANUAL REVIEW**
