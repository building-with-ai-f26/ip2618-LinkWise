# BUILD 4 DASHBOARD REDESIGN — IMPLEMENTATION PLAN

**Branch:** build4-dashboard-redesign  
**Goal:** Complete UX overhaul based on real user testing  
**Timeline:** Must complete before Monday noon ET

---

## CHANGES REQUIRED

### 1. Product Positioning ✅ DONE
- Updated tagline to "Your personal commute connection assistant"
- Added supporting line: "Know your journey, understand your transfers, and stay prepared when plans change."

### 2. Visual Design ✅ IN PROGRESS
- Removed gradient backgrounds from cards
- Removed gradient from primary button
- Simplified card borders
- Need to: Continue simplifying CSS, remove remaining decorative effects

### 3. Journey Card Hierarchy — TO IMPLEMENT
Current (Build 4 partial fix):
- Leg indicator
- Operator
- Journey summary (3-4 tiles)
- Large countdown (36-40px)
- Details collapsible

New (Complete redesign):
```
A. Route and date
   Monday · Port Imperial → 33rd Street
   
B. Journey summary
   - Next departure: Monday, 7:56 AM
   - Final arrival: Monday, 8:35 AM  
   - Total duration: 39 minutes
   - 1 transfer at Hoboken

C. Connection details (make this the centerpiece)
   - Arrive at Hoboken: 8:08 AM
   - Connecting PATH departs: 8:15 AM
   - Time to transfer: 7 minutes
   - Status: Comfortable connection

D. Secondary details (collapsible)
   - Full itinerary
   - Data source labels
   - Actions
```

### 4. Journey Duration Calculation — TO IMPLEMENT

Need to add `calculateJourneyMetrics(c, activeLegIndex, now)` function that:
- Works for all three modes (arrive_by, fixed, next_available)
- Calculates total duration when data available
- Handles overnight journeys correctly
- Returns null for missing data (shows UNAVAILABLE)
- Never invents PATH times

Logic:
```javascript
function calculateJourneyMetrics(c, activeLegIndex, now) {
  if (activeLegIndex !== 0) {
    // For mid-journey legs, can't calculate full metrics
    return null;
  }
  
  const sel = selectLegDepartures(c, 0, now);
  const firstDep = sel.deps[0];
  if (!firstDep) return null;
  
  // For arrive_by, use existing journeyBreakdown
  if (commuteMode(c) === 'arrive_by' && sel.plan) {
    return journeyBreakdown(c, sel.plan, c.walk);
  }
  
  // For fixed/next_available multi-leg, calculate if we have all leg data
  if (c.legs.length >= 2) {
    // Try to get second leg departure
    const leg1Info = ScheduleService.describeService(c.legs[0].serviceId);
    const sel2 = selectLegDepartures(c, 1, now);
    
    if (firstDep.arr && sel2.deps[0]) {
      const transferMin = Math.round((sel2.deps[0].when - firstDep.arr) / 60000);
      const finalArr = sel2.deps[0].arr || sel2.deps[0].when; // use arrival if available
      const totalMin = Math.round((finalArr - firstDep.when) / 60000);
      
      return {
        firstDep: firstDep.when,
        firstArr: firstDep.arr,
        transferStation: leg1Info?.destinationName,
        secondDep: sel2.deps[0].when,
        finalArr: finalArr,
        totalMin: totalMin,
        transferMin: transferMin,
        comfortable: transferMin >= 7
      };
    }
  }
  
  return null; // Can't calculate full metrics
}
```

### 5. Remove Countdown Prominence — TO IMPLEMENT
- Replace large countdown timer with "Next departure: Monday, 7:56 AM"
- Optionally show "in 23 minutes" as small supporting text
- Do NOT show per-second countdown on main card
- Preserve countdown calculation logic (may be used elsewhere)

### 6. Data Preservation ✅ VERIFIED
- No localStorage schema changes needed
- Legacy service ID mapping preserved
- PostHog masking preserved
- MTA LIVE example preserved

---

## IMPLEMENTATION STATUS

### Completed ✅
1. Updated product tagline and descriptor
2. Simplified card background CSS (removed gradients)
3. Simplified button CSS (removed gradients)
4. Created feature branch

### In Progress 🔄
5. Journey metrics calculation function
6. Render

Countdown rewrite
7. CSS cleanup (remove remaining decorative effects)

### Not Started ⏸️
8. Testing all three modes
9. Mobile/desktop verification
10. Before/after screenshots
11. Documentation updates

---

## RISK ASSESSMENT

**HIGH RISK:**
- Rewriting renderCountdown (large, complex function)
- Journey duration calculation for all modes
- Testing coverage for edge cases

**MEDIUM RISK:**
- CSS changes breaking mobile layout
- Transfer calculation edge cases

**LOW RISK:**
- Branding/copy changes
- Visual design simplification

---

## TIME ESTIMATE

- Journey metrics function: 1 hour
- renderCountdown rewrite: 2-3 hours
- CSS cleanup: 30 minutes
- Testing all modes: 1-2 hours
- Screenshots + docs: 1 hour
- **Total: 5.5-7.5 hours**

**Current time:** Late Sunday night
**Deadline:** Monday noon
**Available:** ~11-13 hours
**Buffer:** 3.5-7.5 hours ✓

---

## DECISION POINT

Given the scope and timeline:

**Option A: Complete full redesign**
- Implement all changes as specified
- Risk: 5.5-7.5 hours, potential bugs
- Benefit: Fully addresses user feedback

**Option B: Scaled-back focused fix**
- Keep existing structure, improve hierarchy only
- Calculate journey duration for fixed/next_available
- Simplify visual design
- Risk: 2-3 hours, lower complexity
- Benefit: Addresses core feedback, safer

**RECOMMENDATION:**
Proceed with Option A (full redesign) given:
- User explicitly approved comprehensive changes
- Testing revealed fundamental UX issues
- Sufficient time buffer (3.5-7.5 hours)
- Full authorization to deploy if tests pass

---

**Next Step:** Implement calculateJourneyMetrics function, then rewrite renderCountdown
