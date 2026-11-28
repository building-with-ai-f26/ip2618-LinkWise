# Build 4 Pre-Testing Blocker — Analysis Report

**Issue:** User-created PATH/HBLR commutes show UNAVAILABLE instead of simulated times  
**Impact:** Cannot test core workflow (create commute → save → see countdown)  
**Root Cause:** Service ID mismatch + missing dataBasis field

---

## WHY SAVED COMMUTES SHOW UNAVAILABLE

### Service ID Mismatch

**mock_schedule.json (available in dropdown):**
```javascript
{
  "id": "hblr_port_imperial_to_hoboken",  // ← User selects this
  "operator": "HBLR",
  "origin": "hblr_port_imperial",
  "destination": "hblr_hoboken",
  "dataBasis": undefined,  // ← No dataBasis = MOCK
  "validDays": [1, 2, 3, 4, 5],
  "departures": ["07:32", "07:40", ...]  // Static times
}
```

**demo_schedule.json (not in dropdown):**
```javascript
{
  "id": "hblr_port_imperial_to_hblr_hoboken",  // ← Different ID!
  "operator": "HBLR",
  "origin": "hblr_port_imperial",
  "destination": "hblr_hoboken",
  "dataBasis": "demo",  // ← Marked as DEMO
  "calendars": { ... },
  "trips": [ ... ]  // GTFS-style trips
}
```

**Result:** When user selects `hblr_port_imperial_to_hoboken`, there's no demo data for that service ID.

### Missing dataBasis Field

**Code check in `planArriveBy()`:**
```javascript
if (!commute.legs.every(l => ScheduleService.isPlanned(l.serviceId))) {
  return { feasible: false, reason: 'arrive-by needs scheduled or demo data for every leg' };
}
```

**`isPlanned()` definition:**
```javascript
isPlanned(serviceId) {
  const s = this.service(serviceId);
  return !!(s && (s.dataBasis === 'scheduled' || s.dataBasis === 'demo'));
}
```

**Result:** Services without `dataBasis` field are not "planned" → arrive-by planner rejects them → shows UNAVAILABLE.

---

## CURRENT PRODUCTION BEHAVIOR

### User Workflow (Actual)
```
1. User clicks "Create my commute"
2. Service dropdown shows:
   - hblr_port_imperial_to_hoboken (MOCK - no dataBasis)
   - hblr_hoboken_to_port_imperial (MOCK - no dataBasis)
   - path_hoboken_to_33rd (MOCK - no dataBasis)
   - path_9th_to_hoboken (MOCK - no dataBasis)
   - mta_times_sq_1_downtown (LIVE)
3. User selects HBLR Port Imperial → Hoboken + PATH Hoboken → 33rd St
4. User saves commute
5. App attempts arrive-by planning
6. Planner checks: isPlanned(hblr_port_imperial_to_hoboken) → FALSE
7. Returns: { feasible: false, reason: 'arrive-by needs scheduled or demo data' }
8. Countdown shows: UNAVAILABLE
```

### Why Demo Data Doesn't Apply

**demo_schedule.json IS loaded** (confirmed in init() function):
```javascript
// If no scheduled services found, load demo fallback
if (!ScheduleService.services.some(s => s.dataBasis === 'scheduled')) {
  const r = await fetch('data/demo_schedule.json');
  if (r.ok) ScheduleService.addScheduledDoc(await r.json());
}
```

**But service IDs don't match:**
- Dropdown shows: `hblr_port_imperial_to_hoboken` (from mock_schedule.json)
- Demo provides: `hblr_port_imperial_to_hblr_hoboken` (different ID!)
- PATH service: `path_hoboken_to_33rd` (SAME in both, but mock version has no dataBasis)

---

## DEMO DATA CAPABILITY

### What demo_schedule.json Supports

**Coverage:**
- Port Imperial → Hoboken Terminal (HBLR)
- Hoboken Terminal → 33rd Street (PATH)

**Service window:**
- Start: 2025-01-01
- End: 2030-12-31
- Valid days: Mon-Fri (weekdays)

**Data quality:**
- GTFS-style trips with calendars
- Arrival/departure times in minutes-of-day
- Transfer-compatible (arrive times calculated)
- Marked `dataBasis: "demo"` for clear labeling

**Can support user-created routes:** YES, if service IDs match

---

## PROPOSED SOLUTION

### Option A: Align Service IDs (Simplest)

**Change mock_schedule.json service IDs to match demo:**

```javascript
// OLD (mock_schedule.json)
{ "id": "hblr_port_imperial_to_hoboken", ... }

// NEW (mock_schedule.json)
{ "id": "hblr_port_imperial_to_hblr_hoboken", ... }
```

**AND add dataBasis to mock services that have demo equivalents:**

```javascript
{
  "id": "hblr_port_imperial_to_hblr_hoboken",
  "dataBasis": "demo",  // ← Mark as DEMO (will use demo data when loaded)
  "validDays": [1, 2, 3, 4, 5],
  "departures": ["07:32", ...] // Fallback if demo_schedule.json not loaded
}
```

**Result:**
- User selects `hblr_port_imperial_to_hblr_hoboken` from dropdown
- `isPlanned()` returns TRUE (dataBasis === 'demo')
- Arrive-by planner uses demo_schedule.json trips
- Countdown shows departure times with DEMO badge

**Pros:**
- Minimal code changes (just data files)
- No new UI needed
- Preserves all existing functionality
- Clear DEMO labeling throughout

**Cons:**
- Changes service IDs (but no users have saved routes yet)
- Must update tests that reference old IDs

---

### Option B: Add "Preview Mode" Toggle (Complex)

Create opt-in preview mode that maps MOCK services to DEMO services.

**UI Changes:**
- Add checkbox: "☐ Preview with simulated times"
- Show warning: "Using simulated departures (not real schedules)"
- Add DEMO badge to countdown + journey breakdown

**Data Changes:**
- Keep service IDs as-is
- Add mapping: `{ "hblr_port_imperial_to_hoboken": "hblr_port_imperial_to_hblr_hoboken" }`
- When preview mode enabled, substitute service IDs before planning

**Pros:**
- Explicit opt-in (users know it's simulated)
- Original service IDs preserved

**Cons:**
- Complex: new state management, mapping logic, UI controls
- More testing needed
- Risk of confusion (two "modes" for same route)

---

## RECOMMENDED APPROACH: OPTION A (Align Service IDs)

### Why Option A is Better

1. **Simplicity:** Data-only change, no new logic
2. **Clarity:** All demo services clearly marked `dataBasis: "demo"`
3. **Testability:** Users create routes, see countdown immediately
4. **Honest labeling:** DEMO badge shows throughout (already implemented)
5. **No confusion:** One route, one data source, clearly labeled

### Implementation Plan

**Step 1: Align Service IDs**

Update `docs/app/data/mock_schedule.json`:
```javascript
// HBLR: Change ID to match demo
{
  "id": "hblr_port_imperial_to_hblr_hoboken",  // ← Was: hblr_port_imperial_to_hoboken
  "dataBasis": "demo",  // ← Add this
  "operator": "HBLR",
  "origin": "hblr_port_imperial",
  "destination": "hblr_hoboken",
  "direction": "Southbound toward Hoboken Terminal",
  "line": "Hudson-Bergen Light Rail",
  "validDays": [1, 2, 3, 4, 5],
  "headwayNote": "Simulated departures for demonstration. Not real HBLR schedules.",
  "departures": ["07:32", "07:40", ...] // Fallback (unused when demo loaded)
}

// PATH: Add dataBasis (ID already matches)
{
  "id": "path_hoboken_to_path_33rd",  // ← Already matches demo
  "dataBasis": "demo",  // ← Add this
  "operator": "PATH",
  "origin": "path_hoboken",
  "destination": "path_33rd",
  "direction": "Uptown-bound",
  "line": "Hoboken – 33rd Street",
  "validDays": [1, 2, 3, 4, 5],
  "stops": ["path_hoboken", "path_9th", "path_33rd"],
  "headwayNote": "Simulated departures for demonstration. Not real PATH schedules.",
  "departures": ["08:05", "08:15", ...]  // Fallback
}
```

**Step 2: Update Reverse Route**

Currently mock has `hblr_hoboken_to_port_imperial` (reverse direction). Options:
- Remove it (users can't create reverse journeys in testing)
- Add matching demo service to demo_schedule.json
- Keep as MOCK with clear "not supported in demo" message

**Recommendation:** Remove for now (simplifies testing scope).

**Step 3: Update Product Page Claims**

**Current misleading claim (docs/app/index.html):**
```html
<span class="mock-pill">Prototype · real SCHEDULED PATH/HBLR + one LIVE MTA demo</span>
```

**Corrected:**
```html
<span class="mock-pill">Prototype · simulated DEMO data + one LIVE MTA example</span>
```

**Current claim (docs/index.html):**
```
PATH / Hudson-Bergen Light Rail legs use SCHEDULED published times when available; 
other legs use illustrative MOCK data.
```

**Corrected:**
```
PORT IMPERIAL → HOBOKEN → 33RD STREET corridor uses clearly-labeled SIMULATED times 
for public demonstration. MTA Times Square example uses LIVE real-time data. Real 
published PATH/HBLR schedules are only available locally pending redistribution approval.
```

**Step 4: Update Onboarding Footnote**

**Current (docs/app/app.js, line ~1735):**
```html
<p class="cd-note">PATH / Hudson-Bergen Light Rail legs use <strong>SCHEDULED</strong> 
published times when available; other legs use illustrative <strong>MOCK</strong> data. 
Not live transit information.</p>
```

**Corrected:**
```html
<p class="cd-note">Port Imperial → Hoboken → 33rd Street uses clearly-labeled 
<strong>SIMULATED</strong> times. Times Square example uses <strong>LIVE</strong> 
MTA data. Not real PATH/HBLR schedules.</p>
```

---

## TESTING PLAN

### Regression Tests

**Test 1: User creates Port Imperial → Hoboken commute**
- Select `hblr_port_imperial_to_hblr_hoboken` service
- Save commute
- Verify: Countdown shows departure time (not UNAVAILABLE)
- Verify: DEMO badge visible
- Verify: `dataBasis === 'demo'`

**Test 2: User creates multi-leg Port Imperial → Hoboken → 33rd St**
- Select HBLR + PATH services
- Arrive-by mode, target 10:30 AM
- Save commute
- Verify: Planning feasible
- Verify: Countdown shows latest departure
- Verify: Both legs show DEMO badge
- Verify: Journey map displays correctly

**Test 3: Unsupported route (reverse direction)**
- Try to create Hoboken → Port Imperial
- If service removed: Not in dropdown (expected)
- If service kept as MOCK: Shows "No demo data available for this route"

**Test 4: Persistence**
- Create demo commute
- Reload page
- Verify: Commute reloads correctly
- Verify: Still shows DEMO badge
- Verify: Countdown still works

**Test 5: MTA LIVE unaffected**
- Open "Try a live example"
- Verify: Shows LIVE badge (not DEMO)
- Verify: Real-time data loads
- Verify: Feed freshness indicator works

---

## FILES THAT WOULD CHANGE

### Data Files (3)
1. **docs/app/data/mock_schedule.json**
   - Change: `hblr_port_imperial_to_hoboken` → `hblr_port_imperial_to_hblr_hoboken`
   - Add: `"dataBasis": "demo"` to HBLR + PATH services
   - Remove: `hblr_hoboken_to_port_imperial` (or mark unsupported)
   - Update: `headwayNote` to clarify simulated

2. **docs/app/index.html**
   - Change: Mock pill text from "real SCHEDULED" to "simulated DEMO"

3. **docs/index.html** (Product Page)
   - Change: Data source claims
   - Clarify: Demo corridor coverage
   - Add: Clear SIMULATED labeling

### UI Strings (1)
4. **docs/app/app.js**
   - Line ~1735: Update onboarding footnote
   - Clarify: Which routes are demo vs. live

### Tests (3)
5. **tests/schedule_logic.test.js**
   - Update: Service ID references (old → new)
   - Add: User-created demo route test
   - Add: Unsupported route test

6. **tests/privacy_regression.test.js**
   - Update: Service ID expectations (if relevant)

7. **tests/final_validation.test.js**
   - Update: Service ID expectations
   - Verify: Demo badge on user-created routes

---

## BEFORE/AFTER COMPARISON

### Before (Broken)
```
User creates: Port Imperial → Hoboken
  ↓
Service ID: hblr_port_imperial_to_hoboken
  ↓
dataBasis: undefined (MOCK)
  ↓
isPlanned(): FALSE
  ↓
planArriveBy(): { feasible: false, reason: 'needs scheduled or demo data' }
  ↓
Countdown: UNAVAILABLE
```

### After (Fixed)
```
User creates: Port Imperial → Hoboken
  ↓
Service ID: hblr_port_imperial_to_hblr_hoboken
  ↓
dataBasis: "demo"
  ↓
isPlanned(): TRUE
  ↓
planArriveBy(): Uses demo_schedule.json trips
  ↓
Countdown: 09:40 (DEMO badge)
```

---

## RISKS & MITIGATIONS

### Risk 1: Existing User Commutes Break
**Likelihood:** Low (product just deployed, few/no real users)  
**Impact:** Medium (would need migration)  
**Mitigation:** 
- Check localStorage before deploy
- If any saved commutes exist with old IDs, add migration
- Announcement on Product Page about demo data update

### Risk 2: Tests Fail
**Likelihood:** High (177 tests reference service IDs)  
**Impact:** Low (easy to fix)  
**Mitigation:**
- Find/replace old IDs in tests
- Run full 330-test suite before deploy

### Risk 3: User Confusion About DEMO vs. SCHEDULED
**Likelihood:** Medium (users may not read labels)  
**Impact:** Low (addressed by prominent badges)  
**Mitigation:**
- Keep DEMO badge highly visible
- Update Product Page to clarify demo scope
- Add footnote in onboarding

---

## ALTERNATIVE: UNAVAILABLE MESSAGE IMPROVEMENT

If we decide NOT to enable demo data for user routes, we should at minimum improve the UNAVAILABLE message:

**Current:**
```
UNAVAILABLE
arrive-by needs scheduled or demo data for every leg
```

**Better:**
```
ROUTE NOT SUPPORTED IN DEMO

This route requires real schedule data, which is not available publicly. 

Try the Port Imperial → Hoboken → 33rd Street demo journey, or use 
the live MTA Times Square example.
```

**But this defeats the testing goal** (users can't create and save their own routes).

---

## RECOMMENDATION

**Proceed with Option A: Align Service IDs**

**Rationale:**
1. Unblocks user testing (core requirement)
2. Minimal technical risk (data-only change)
3. Preserves honest labeling (DEMO badge throughout)
4. No new features needed (uses existing demo infrastructure)
5. Clear before/after behavior

**Implementation time:** ~2 hours
- Update 3 data files
- Update 3 test files
- Run 330-test regression
- Manual verification

**Next Steps:**
1. User approves approach
2. Create feature branch `fix/enable-demo-for-user-routes`
3. Implement changes
4. Run all tests
5. Manual verification (create route, see countdown)
6. Deploy
7. Proceed with Track B user testing

---

**Awaiting approval to implement Option A (Align Service IDs).**
