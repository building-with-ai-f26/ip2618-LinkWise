# BUILD 4 UX FIX — CRITICAL ISSUE INVESTIGATION

**Date:** Sunday, November 29, 2026, Late Evening  
**Issue:** Journey summary not appearing for existing saved commutes  
**Reporter:** User testing with existing "Morning to NYU" commute  
**Deadline:** Monday, November 30, 12:00 PM ET

---

## PROBLEM STATEMENT

User reports that after Build 4 deployment, an existing saved two-leg commute still shows:
- Large central countdown (not demoted)
- "COMFORTABLE" without clear context
- Only first-leg boarding/arrival times
- No visible total journey duration
- No final destination arrival time
- No transfer summary
- Large "I'm on this train" button (not demoted)

**Expected:** Journey summary should be primary, countdown secondary (per Fix 1)

**Actual:** Old countdown-first UI still displaying

---

## ROOT CAUSE ANALYSIS

### Deployment Verification

**Current Commit:** `b686cab` (Correct app tagline)  
**Previous Commit:** `57426f1` (Build 4 UX fixes)  
**Status:** Both commits deployed successfully

**Evidence deployment worked:**
- Tagline updated ✓
- DEMO labels showing ✓
- Sample journey button present ✓

---

### Code Investigation

**Journey Summary Rendering Logic (lines 1412-1427):**

```javascript
if (activeLegIndex === 0 && plan && plan.feasible) {
  if (!plan.isToday) {
    nextCommuteLine = `...`;
  }
  if (plan.mode === 'arrive_by') {
    const bd = journeyBreakdown(c, plan, plan.walk);
    if (bd) {
      summaryHtml = `<div class="jsum">...</div>`;
      journeyPanel = journeyPanelHtml(bd, destLabel, ...);
    }
  }
}
```

**Critical Finding:** Journey summary (`summaryHtml`) only renders when:
1. `activeLegIndex === 0` (first leg) ✓
2. `plan && plan.feasible` (valid plan exists) ✓
3. `plan.mode === 'arrive_by'` (arrive-by mode) ❌ **PROBLEM**

---

### Why User's Commute Doesn't Show Journey Summary

**Hypothesis:** User's existing "Morning to NYU" commute is in `fixed` or `next_available` mode, NOT `arrive_by` mode.

**Commute Modes (from `commuteMode()` function):**
- `arrive_by` — Plan backward from target arrival time
- `fixed` — Specific departure time for leg 1
- `next_available` — Soonest departure from now

**Default for old commutes:** If no `scheduleMode` property, defaults to `fixed` or `next_available` depending on `preferredTime`

**Result:** Journey summary is completely missing for `fixed` and `next_available` mode commutes.

---

### Impact Assessment

**Affected Commutes:**
- ✅ **New arrive-by commutes:** Journey summary appears (Fix 1 works)
- ✅ **Sample journey:** Pre-filled as arrive-by mode (Fix 2 works)
- ❌ **Existing fixed mode commutes:** No journey summary (Fix 1 fails)
- ❌ **Existing next_available commutes:** No journey summary (Fix 1 fails)
- ❌ **New fixed/next_available commutes:** No journey summary (Fix 1 fails)

**Severity:** HIGH — Fix 1 only works for one of three commute modes

---

### Why This Wasn't Caught

**Testing Gap:**
1. Sample journey was pre-filled as `arrive_by` mode ✓
2. Demo commute in `demo_schedule.json` is `arrive_by` mode ✓
3. Testing focused on new sample journey, not existing saved commutes ❌
4. Manual testing didn't create `fixed` or `next_available` mode commutes ❌

**Lesson:** Need to test all commute modes, not just the primary use case.

---

## DATA AVAILABILITY BY MODE

### arrive_by Mode (Currently Works)

**Available Data:**
- `plan.board` — First departure time
- `plan.walk` — Walking time to destination
- `journeyBreakdown()` — Complete journey breakdown
  - `bd.departure` — Board time
  - `bd.totalMin` — Total journey duration
  - `bd.destArrive` — Final destination arrival
  - `bd.targetDate` — Target arrival time
  - `bd.arriveEarlyMin` — Buffer (early/late)
  - Full per-leg breakdown with transfers

**Journey Summary:** Full 4-tile grid (Depart, Total, Arrive, Early/Late)

---

### fixed / next_available Modes (Currently Broken)

**Available Data:**
- `deps[0].when` — First leg departure time
- `deps[0].arr` — First leg arrival time (if scheduled service)
- `c.legs.length` — Number of legs
- `transfer` object (if multi-leg) — Transfer buffer info
- Individual leg departure times

**NOT Available:**
- Complete journey breakdown (`journeyBreakdown()` not called)
- Total journey duration (not calculated)
- Final destination arrival time (not in plan)
- Walking time to destination (may be in `c.walkMinutes` but not used)

**Journey Summary:** Cannot create full 4-tile grid with current data

---

## MINIMAL SAFE CORRECTION STRATEGY

### Goal
Show a simplified journey summary for ALL multi-leg commutes, not just arrive-by.

### Approach
1. **For arrive_by mode:** Keep current full 4-tile summary (works correctly)
2. **For fixed/next_available multi-leg:** Create simplified 2-3 tile summary from available data
   - Departure time (from `deps[0].when`)
   - First transfer at (from `deps[0].arr` + transfer station)
   - Second leg departure (if transfer data available)
   - If complete data unavailable: "Journey in progress" or "Leg 1 of 2"

### Non-Goals
- Do NOT rewrite scheduling engine
- Do NOT calculate full journey breakdown for non-arrive-by modes
- Do NOT invent missing data
- Do NOT break existing functionality

---

## PROPOSED FIX

### Option A: Simplified Multi-Leg Summary (Recommended)

**For multi-leg commutes in fixed/next_available mode:**

```javascript
if (c.legs.length >= 2 && activeLegIndex === 0) {
  // Simple multi-leg summary (not full journey breakdown)
  const leg1Dep = deps[0].when;
  const leg1Arr = deps[0].arr;
  
  summaryHtml = `
    <div class="jsum jsum-simple">
      <div class="jsum-i"><div class="jsum-k">Depart</div><div class="jsum-v">${fmtClock(leg1Dep)}</div></div>
      ${leg1Arr ? `<div class="jsum-i"><div class="jsum-k">Transfer at</div><div class="jsum-v">${fmtClock(leg1Arr)}</div></div>` : ''}
      <div class="jsum-i jsum-hero"><div class="jsum-k">Multi-leg Journey</div><div class="jsum-v">Leg 1 of ${c.legs.length}</div></div>
    </div>`;
}
```

**Advantages:**
- Uses only available data (no calculations)
- Shows something for all multi-leg commutes
- Honest about what's known vs unknown
- Low risk (no complex logic)

**Disadvantages:**
- Not as informative as full arrive-by summary
- Doesn't show total duration (not calculated)

---

### Option B: Calculate Total Duration for Fixed/Next Available (Higher Risk)

**Attempt to calculate total journey time:**

```javascript
// For fixed/next_available multi-leg, calculate total time if possible
if (c.legs.length >= 2 && activeLegIndex === 0 && plan.mode !== 'arrive_by') {
  const leg1Dep = deps[0].when;
  
  // Try to get last leg arrival (requires fetching all legs)
  const lastLegDeps = selectLegDepartures(c, c.legs.length - 1, leg1Dep).deps;
  const lastArr = lastLegDeps[0]?.arr;
  
  if (lastArr) {
    const totalMin = Math.round((lastArr - leg1Dep) / 60000);
    summaryHtml = `<div class="jsum">...</div>`; // Full summary with total
  } else {
    summaryHtml = `<div class="jsum jsum-simple">...</div>`; // Fallback
  }
}
```

**Advantages:**
- Shows total duration when possible
- More consistent with arrive-by experience

**Disadvantages:**
- Requires fetching departure data for all legs
- More complex logic (higher bug risk)
- May fail if intermediate transfers aren't feasible
- Tight deadline (risk of introducing bugs)

---

## RECOMMENDED APPROACH

### Phase 1: Minimal Fix (Tonight)

**Implement Option A (Simplified Multi-Leg Summary)**

**Changes:**
1. Add simplified journey summary for multi-leg `fixed`/`next_available` commutes
2. Show: Depart time, Transfer at (if available), "Leg X of Y"
3. Keep full 4-tile summary for `arrive_by` mode (unchanged)
4. Visually demote countdown for ALL modes (CSS already in place)

**Files to modify:**
- `docs/app/app.js` — Add simplified summary logic after line 1427

**Risk:** LOW (uses existing data, no calculations)

**Impact:** Journey summary appears for all multi-leg commutes, addressing user's finding

---

### Phase 2: If Time Permits (Monday Morning)

**Consider Option B (Calculate Total Duration)**

**Only if:**
- Phase 1 deployed and tested successfully
- Sufficient time before deadline (> 4 hours)
- No regression test failures

**Otherwise:** Ship Phase 1 and document limitation

---

## TESTING REQUIREMENTS

### Before Deployment

**Test Scenarios:**
1. ✅ Existing arrive-by commute (should keep full summary)
2. ✅ Existing fixed mode commute (should show simplified summary)
3. ✅ Existing next_available commute (should show simplified summary)
4. ✅ New sample journey (should show full summary)
5. ✅ Single-leg commute (should NOT show journey summary)
6. ✅ MTA LIVE demo (single-leg, should work as before)

**Test Methods:**
- Create test commutes in each mode
- Load existing "Morning to NYU" commute
- Verify countdown is visually demoted
- Verify journey info is prominent
- Run full regression suite (349 tests)

---

### Screenshots Required

**Before (Current Production):**
- Existing two-leg fixed mode commute showing large countdown
- No journey summary visible
- "COMFORTABLE" without context

**After (Proposed Fix):**
- Same commute showing simplified journey summary
- Demoted countdown (36-40px)
- Clear multi-leg indication

---

## IMPLEMENTATION ESTIMATE

**Option A (Simplified Summary):**
- Code changes: 30 minutes
- Testing: 30 minutes
- Screenshots: 15 minutes
- Deployment: 15 minutes
- **Total: ~1.5 hours**

**Option B (Full Calculation):**
- Code changes: 1-2 hours
- Testing: 1 hour
- Debugging: 0.5-1 hour
- Screenshots: 15 minutes
- Deployment: 15 minutes
- **Total: ~3-4.5 hours**

---

## DEADLINE CONSTRAINT

**Current Time:** Sunday, Nov 29, Late Evening  
**Deadline:** Monday, Nov 30, 12:00 PM ET  
**Time Remaining:** ~12-14 hours

**Recommendation:** Implement Option A tonight (1.5 hours), leaving 10+ hours for documentation and final submission prep.

**Risk Assessment:**
- Option A: LOW risk (simple, testable, leaves buffer time)
- Option B: MEDIUM-HIGH risk (complex, could introduce bugs, tight timeline)

---

## NEXT STEPS

1. **Get user approval** for Option A (simplified summary approach)
2. **Implement** simplified multi-leg summary for fixed/next_available modes
3. **Test** with existing "Morning to NYU" commute
4. **Capture** before/after screenshots
5. **Run** full regression suite (349 tests)
6. **Deploy** after approval
7. **Verify** production deployment
8. **Document** in Build 4 submission materials

---

## PROPOSED CODE CHANGE (Option A)

**Location:** `docs/app/app.js`, after line 1427 (after arrive_by summary logic)

```javascript
// Journey summary for arrive_by mode (existing, keep as-is)
if (plan.mode === 'arrive_by') {
  const bd = journeyBreakdown(c, plan, plan.walk);
  if (bd) {
    // ... existing full 4-tile summary ...
  }
}

// NEW: Simplified journey summary for multi-leg fixed/next_available
else if (c.legs.length >= 2 && activeLegIndex === 0) {
  const leg1Dep = deps[0]?.when;
  const leg1Arr = deps[0]?.arr;
  const transferStation = info?.destinationName || 'transfer point';
  
  if (leg1Dep) {
    const tiles = [];
    
    // Always show departure
    tiles.push(`<div class="jsum-i"><div class="jsum-k">Depart</div><div class="jsum-v">${fmtClock(leg1Dep)}</div></div>`);
    
    // Show transfer if arrival time available
    if (leg1Arr) {
      tiles.push(`<div class="jsum-i"><div class="jsum-k">Transfer at</div><div class="jsum-v">${fmtClock(leg1Arr)}</div></div>`);
    }
    
    // Hero tile: Multi-leg indicator
    tiles.push(`<div class="jsum-i jsum-hero"><div class="jsum-k">Multi-leg Journey</div><div class="jsum-v">Leg 1 of ${c.legs.length}</div></div>`);
    
    summaryHtml = `<div class="jsum jsum-simple">${tiles.join('')}</div>`;
  }
}
```

**CSS Addition (if needed):**
```css
.jsum-simple { grid-template-columns: repeat(3, 1fr); }
@media (max-width: 380px) { .jsum-simple { grid-template-columns: repeat(2, 1fr); } }
```

---

## USER CONFIRMATION NEEDED

**Questions:**
1. Approve Option A (simplified summary) for tonight's deployment?
2. Or prefer Option B (full calculation) despite higher risk and time requirement?
3. Any specific information must be shown for user's "Morning to NYU" commute?

**Awaiting approval before implementing fix.**
