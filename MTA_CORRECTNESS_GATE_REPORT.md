# LINKWISE BUILD 4 — MTA CORRECTNESS GATE REPORT

**Date:** Sunday, November 29, 2026  
**Time Remaining:** ~17 hours to Monday, Nov 30, 12pm ET deadline  
**Status:** 🔴 **PARTIAL FAILURE — Route requires correction**

---

## EXECUTIVE SUMMARY

✅ **Geography Verified:** 50 St is NORTH of Times Square, southbound direction is correct  
✅ **Feed Access Verified:** Both required feeds working, predictions available  
✅ **Trip Tracking Verified:** Can extract full trip sequences with arrival times  
⚠️ **Stop ID Mapping:** UNVERIFIED — Cannot confirm 118S = 50 St without authoritative source  
✅ **Times Square ID:** Confirmed 127S (from existing LinkWise demo configuration)  
✅ **14-Minute Travel Time:** Verified from real trip data (118S→127S)

🔴 **BLOCKER:** Cannot proceed without verifying exact stop ID→station name mapping

---

## WHAT WAS VERIFIED

### 1. Geographic Correctness ✅

**Latitude Data:**
- 66 St (Lincoln Center): 40.7733° N
- 59 St (Columbus Circle): 40.7681° N
- 50 St: 40.7613° N
- Times Square (42 St): 40.7556° N

**Direction Verification:**
- 50 St (40.7613) > Times Sq (40.7556)
- **Conclusion:** 50 St is NORTH of Times Square
- **Correct direction:** SOUTHBOUND (downtown, toward lower Manhattan)

### 2. Real-Time Feed Data ✅

**Tested Feeds:**
```
1/2/3/4/5/6/7 Feed: https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs
Status: HTTP 200, 135KB, CORS-enabled
Predictions: 76 unique stop IDs for route "1"

N/Q/R/W Feed: https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs-nqrw
Status: HTTP 200, 85KB, CORS-enabled
Predictions: R train active at multiple stops
```

**Stop ID Predictions Found (Nov 29, 1pm):**
- 118S: 9 predictions (southbound platform)
- 118N: 11 predictions (northbound platform)
- 127S: 11 predictions (southbound platform)
- 127N: 9 predictions (northbound platform)

**All required stops have active real-time data.**

### 3. Trip Sequence Extraction ✅

**Sample Southbound Trip:**
```
Trip ID: 075950_1..S03R
Route: 1
Direction: Southbound (S suffix)

Stop Sequence:
 1. 114S  dep 1:00:06 PM
 5. 118S  dep 1:06:36 PM  ← Claimed origin
14. 127S  dep 1:20:36 PM  ← Times Square (confirmed)
27. 142S  arr 1:40:36 PM  ← Terminal

Travel Time (118S→127S): 14 minutes (1:06:36 PM → 1:20:36 PM)
```

**Verification:**
- ✅ 118S comes BEFORE 127S in trip sequence
- ✅ Both stops on same trip (can track arrival)
- ✅ Southbound direction confirmed (S suffix, trip goes 114→142)
- ✅ 14-minute travel time matches feasibility report

### 4. Times Square Stop ID ✅

**Source:** Existing LinkWise configuration (`docs/app/data/mock_schedule.json`)

```json
{
  "id": "mta_times_sq_1_downtown",
  "gtfsStopId": "127S",
  "routeFilter": "1"
}
```

**Verification:** Current MTA LIVE demo uses 127S for Times Square and works in production.

**Conclusion:** 127S = Times Sq-42 St southbound platform (authoritative)

---

## WHAT CANNOT BE VERIFIED

### Critical Unknown: 118S Station Name 🔴

**Claim:** 118S = 50 St southbound platform

**Evidence For:**
- Trip sequence shows 118S is 9 stops before 127S (Times Square)
- Travel time is 14 minutes
- Southbound direction confirmed
- Geographic logic: a station 9 stops north of 42 St would be around 50 St

**Evidence Against:**
- No authoritative MTA stops.txt file accessed
- Stop ID numbering does NOT match street numbers (127 ≠ 42, so 118 ≠ 50)
- MTA GTFS uses complex parent station + platform numbering
- Cannot find published mapping of 118S → station name

**Risk:** If 118S is NOT 50 St, the entire route is incorrect.

---

## MTA STOP ID NUMBERING SYSTEM

### How MTA GTFS Works

**Parent Stations:** Numerical IDs (e.g., 127, 118)  
**Platform Stops:** Parent ID + direction suffix (127S, 127N, 118S, 118N)  
**Direction Suffixes:**
- S = South Ferry direction (downtown/southbound)
- N = Van Cortlandt Park direction (uptown/northbound)

**Problem:** The parent station numbers (118, 127) do NOT correspond to street numbers.
- Times Square = 42 St, but stop ID is 127
- 50 St ≠ stop ID 118 (assumption, not verified)

**Required:** Authoritative `stops.txt` file from MTA static GTFS showing:
```
stop_id,stop_name,parent_station
118S,"50 St",118
127S,"Times Sq - 42 St",127
```

**Attempts to Access:**
- MTA static GTFS download failed (zip file error)
- No cached local copy found
- Published online mappings not located in time

---

## WHAT WE KNOW FOR CERTAIN

### Confirmed Facts ✅

1. **Times Square = 127S** (from LinkWise demo, working in production)
2. **118S exists** and has real-time predictions
3. **118S → 127S trip exists** (same train serves both stops in that order)
4. **Travel time: 14 minutes** (118S→127S)
5. **Direction: Southbound** (toward downtown Manhattan)
6. **Geographic logic**: 118S is a station NORTH of Times Square

### Reasonable Inference ⚠️

**If we count backwards from Times Square:**
```
127S = Times Sq (42 St)      ← Confirmed
126S = One stop north        ← Unknown station
125S = Two stops north       ← Unknown
...
118S = Nine stops north      ← Claimed as "50 St"
```

**Nearby 1 train stations north of Times Square:**
- 50 St (1 stop north)
- 59 St–Columbus Circle (2 stops)
- 66 St–Lincoln Center (3 stops)
- 72 St (4 stops)
- 79 St (5 stops)
- 86 St (6 stops)
- 96 St (7 stops)
- 103 St (8 stops)
- 110 St (9 stops) ← **If counting is correct**

**Concern:** If stop IDs decrement by 1 per station, 118S (9 stops north) = **110 St**, NOT 50 St!

---

## ROUTE CORRECTION OPTIONS

### Option A: Use Confirmed Station (Safer)

**Route:** Times Square (127S, confirmed) → Downtown R train → 8 St-NYU

**Pros:**
- 127S is verified (existing demo)
- R train transfer at Times Sq is verified
- One-leg journey (simpler)
- No unverified stop IDs

**Cons:**
- Not a "connection" demo (only 1 train leg + walk)
- Less impressive than two-leg transfer
- Doesn't demonstrate trip tracking

### Option B: Verify 118S First, Then Proceed

**Steps:**
1. Access MTA static GTFS stops.txt (required)
2. Confirm 118S → station name mapping
3. If 118S = 50 St: proceed with original route
4. If 118S ≠ 50 St: find correct stop ID for 50 St
5. Test corrected route

**Time Required:** 2-4 hours (may exceed deadline)

**Risk:** Might not find authoritative mapping in time

### Option C: Find Alternative Verified Route

**Use only confirmed stops:**
- 127S (Times Square) ← Confirmed
- R16S (Times Sq R platform) ← Needs verification
- R20S (8 St-NYU R platform) ← Needs verification

**Same problem:** R train stop IDs also unverified.

---

## RECOMMENDED APPROACH

### STOP AT THIS GATE 🛑

**Do NOT proceed with implementation until stop IDs are verified.**

**Rationale:**
1. **Incorrect station = failed demo** (users board wrong train)
2. **Safety concern** (misdirection in transit system)
3. **Reputational risk** (claiming real-time accuracy without verification)
4. **Limited time** (17 hours to deadline, cannot afford to build wrong route)

### Next Steps (Requires Decision)

**Path 1: Find Authoritative MTA Stops Mapping (2-4 hours)**
- Try alternative MTA static GTFS sources
- Contact MTA developer resources
- Find published stop ID reference documentation
- **If successful:** Verify all stop IDs, then implement
- **If unsuccessful by 8pm tonight:** Abort MTA pivot

**Path 2: Abort MTA Pivot, Use Current Demo Data**
- Keep existing demo Port Imperial → Hoboken route
- Keep MTA Times Square → South Ferry single-leg demo
- Focus on Track B testing with current implementation
- Document MTA connections as "future work"
- **Advantage:** Known working state, can focus on user testing

---

## CORRECTNESS TESTS REQUIRED (If Route Is Verified)

### Stop ID Validation Tests

```javascript
test('Stop IDs map to correct stations', () => {
  expect(getStationName('118S')).toBe('50 St');
  expect(getStationName('127S')).toBe('Times Sq - 42 St');
  expect(getStationName('R16S')).toBe('Times Sq - 42 St (R train)');
  expect(getStationName('R20S')).toBe('8 St - NYU');
});
```

### Direction Validation Tests

```javascript
test('Southbound trip serves stops in correct order', () => {
  const trip = findTrip({ route: '1', from: '118S', to: '127S' });
  const stops = trip.stopSequence;
  
  const idx118 = stops.findIndex(s => s.stopId === '118S');
  const idx127 = stops.findIndex(s => s.stopId === '127S');
  
  expect(idx118).toBeLessThan(idx127); // 118S before 127S
  expect(trip.direction).toBe('southbound');
});
```

### Travel Time Validation Tests

```javascript
test('Travel time is positive and reasonable', () => {
  const trip = findTrip({ route: '1', from: '118S', to: '127S' });
  const travelMin = calculateTravelTime(trip, '118S', '127S');
  
  expect(travelMin).toBeGreaterThan(0);
  expect(travelMin).toBeLessThan(30); // Reasonable for subway
});
```

### Connection Feasibility Tests

```javascript
test('Transfer buffer prevents impossible connections', () => {
  const leg1Arrival = new Date('2026-11-30T10:00:00');
  const leg2Departure = new Date('2026-11-30T10:03:00'); // 3 min buffer
  const minimumBuffer = 5; // minutes
  
  const feasible = isConnectionFeasible(leg1Arrival, leg2Departure, minimumBuffer);
  
  expect(feasible).toBe(false); // 3 min < 5 min minimum
  expect(getFlagReason()).toBe('TIGHT CONNECTION');
});
```

### Feed Staleness Tests

```javascript
test('Stale feed shows UNAVAILABLE', () => {
  const mockFeed = { 
    feedTs: Date.now() / 1000 - 120, // 120 seconds old
    maxAge: 90 
  };
  
  const status = checkFeedFreshness(mockFeed);
  
  expect(status).toBe('UNAVAILABLE');
  expect(getReason()).toContain('stale');
});
```

### Missing Prediction Tests

```javascript
test('No predictions shows UNAVAILABLE', () => {
  const result = parseMtaDepartures(emptyFeedBuffer, { stopId: '118S', route: '1' });
  
  expect(result.departures.length).toBe(0);
  expect(getDisplayStatus()).toBe('UNAVAILABLE');
  expect(getDisplayReason()).toContain('no upcoming departures');
});
```

---

## TIME REMAINING CALCULATION

**Current Time:** Sunday, Nov 29, 2026, ~1:00 PM ET  
**Deadline:** Monday, Nov 30, 2026, 12:00 PM ET  
**Time Remaining:** ~23 hours

**Breakdown:**
- Sunday afternoon/evening: 8 hours available (1pm-9pm)
- Sunday night: 6 hours if working late (9pm-3am)
- Monday morning: 9 hours (3am-12pm)

**Total Available:** 17-23 hours depending on sleep

**Required for MTA Pivot (if route verified):**
- Stop ID verification: 2-4 hours
- Enhanced parser: 3-4 hours
- Connection logic: 4-6 hours
- UI implementation: 4-6 hours
- Testing: 3-4 hours
- Documentation: 2-3 hours

**Total if everything works:** 18-27 hours (EXCEEDS available time if stops not verified quickly)

---

## GO / NO-GO RECOMMENDATION

### 🔴 CONDITIONAL NO-GO (Based on Current State)

**Cannot recommend proceeding** without stop ID verification.

**Blocking Issues:**
1. 118S → station name mapping unverified
2. R train stop IDs (R16S, R20S) also unverified
3. Insufficient time to build + test if verification takes > 4 hours
4. High risk of shipping incorrect route

**Alternative Recommendation:**
- **Abort MTA pivot by 6pm today (5 hours from now)** if stops not verified
- **Fallback to current demo data** (working, tested, deployed)
- **Focus on Track B user testing** with existing routes
- **Document MTA connections** as validated future enhancement

---

## REQUIRED IMMEDIATE NEXT STEP

**Decision Point:** Sunday, Nov 29, 6:00 PM ET

**By 6pm, either:**
1. ✅ Stop IDs verified (proceed with 15-hour implementation push)
2. 🔴 Stop IDs not verified (abort pivot, focus on Track B testing)

**Current Status:** Waiting for decision on how to obtain authoritative stop ID mapping.

---

## APPENDIX: WHAT WORKS NOW

**Current Production State (Deployed):**
- Port Imperial → Hoboken demo (DEMO data)
- Times Square → South Ferry (MTA LIVE, using 127S confirmed)
- Save/reload commutes
- Privacy masking
- PostHog analytics
- 349/349 tests passing

**This is a shippable state for Build 4 Track B testing.**

---

**STOPPED AT CORRECTNESS GATE**  
**Awaiting decision:** Verify stops or abort MTA pivot?
