# Build 4 Track B — Phase 1 Complete: Testing Preparation

**Track:** B (User Experience Evaluation)  
**Deadline:** Monday, November 30, 2026 at noon ET  
**Status:** ✅ **Phase 1 Complete — Ready for Real User Testing**

---

## PHASE 1 DELIVERABLES ✅

### 1. Production Confirmation ✅
**Current commit:** `eb7b14b` (Deslop Refinement)  
**Deployed:** Nov 27, 2026 03:17 UTC  
**Production URL:** https://building-with-ai-f26.github.io/ip2618-LinkWise/app/  
**Product Page:** https://building-with-ai-f26.github.io/ip2618-LinkWise/  
**Status:** Live and accessible

### 2. PostHog Verification ✅
**Configuration:**
- ✅ Session recording enabled
- ✅ Privacy masking configured (`.cmx-name`, `.cmx-route`, etc.)
- ✅ Tester notice with opt-out control
- ✅ Custom event tracking (`viewed_live_countdown`)
- ✅ Dashboard accessible at https://us.posthog.com/

### 3. Current Workflow Audit ✅
**Identified limitations:**
- Limited service routes (5 available, missing common corridors)
- Complex onboarding form (11+ inputs for arrive-by mode)
- Unclear data source labeling (MOCK/DEMO/SCHEDULED distinction)
- Untested mobile usability (small touch targets, drawer scrolling)
- No guidance for infeasible routes or empty states

### 4. Testing Materials Prepared ✅
**Documents created:**
1. **BUILD_4_TRACK_B_TESTING_PROTOCOL.md** — Comprehensive testing plan
2. **PARTICIPANT_OBSERVATION_TEMPLATE.md** — Structured observation form
3. **POSTHOG_REPLAY_GUIDE.md** — Step-by-step replay retrieval
4. **BUILD_4_TRACK_B_PHASE_1_COMPLETE.md** — This summary

---

## USER TESTING TASK (Ready to Deploy)

### Primary Task
**"Imagine you commute between New Jersey and New York several days a week. Open LinkWise, create and save a recurring commute, and find out when you should leave to catch your next connection."**

### Participant Profile
- **Target:** 3-5 people outside class (NYU students, friends, family)
- **Requirement:** Familiar with multi-leg commuting (NJ→NYC preferred)
- **Device:** Any (mobile or desktop)
- **Starting point:** Product Page (https://building-with-ai-f26.github.io/ip2618-LinkWise/)

### Success Criteria
✅ Create commute with ≥1 leg  
✅ Save commute successfully  
✅ See countdown showing when to leave  
✅ Understand data source (real vs. simulated)

---

## AVAILABLE ROUTES (For Participant Reference)

**Current services in production:**

**HBLR (Hudson-Bergen Light Rail):**
- Port Imperial → Hoboken Terminal (Southbound)
- Hoboken Terminal → Port Imperial (Northbound)

**PATH:**
- Hoboken Terminal → 33rd Street (Uptown-bound)
- 9th Street → Hoboken Terminal (Transit Hub-bound)

**MTA Subway (LIVE demo):**
- Times Sq–42 St → South Ferry (Downtown, 1 train)

**Note:** Participants may request routes not yet supported. Document this as feedback.

---

## DATA COLLECTION CHECKLIST

### For Each Participant (3-5 total)

**Before session:**
- [ ] Participant ID assigned (P1, P2, P3, etc.)
- [ ] Informed consent obtained (recording notice, task description)
- [ ] Observation template printed/opened

**During session:**
- [ ] Task completion tracked (11-step checklist)
- [ ] Friction points noted (timestamps, quotes, behaviors)
- [ ] Errors/abandonment documented
- [ ] Mobile issues observed (if applicable)
- [ ] Time to completion recorded

**After session:**
- [ ] Post-task questions asked (4 questions)
- [ ] Participant feedback collected (open-ended)
- [ ] PostHog session ID retrieved
- [ ] Replay URL exported and timestamped

---

## POSTHOG REPLAY RETRIEVAL (After All Sessions)

**Access:** https://us.posthog.com/ → Session recordings

**Filter by:**
1. Date range: [Your testing period]
2. Domain: `building-with-ai-f26.github.io/ip2618-LinkWise`
3. Duration: >2 minutes

**Export for each participant:**
```
P[ID]: [Replay URL]
  - [Timestamp] [Key moment]
  - [Timestamp] [Friction point]
  - [Timestamp] [Completion/abandonment]
```

**Check:**
- ✓ Masking working (commute names should be blurred/`***`)
- ✓ Dead clicks highlighted (red dots)
- ✓ Rage clicks flagged (frustration indicators)
- ✓ Console errors noted (may explain failures)

---

## EVIDENCE REQUIREMENTS (For Phase 2)

### Top 3 Friction Points
For each issue, document:
1. **Frequency:** How many participants? (X/5)
2. **Severity:** Blocked completion? (Critical/High/Medium/Low)
3. **Evidence:**
   - Direct participant quotes
   - PostHog replay URLs with timestamps
   - Screenshots of problem area
4. **Current state:** What it looks like now
5. **Proposed fix:** Smallest effective change

### Example Evidence Format
```
Friction Point #1: "Arrive buffer" field confusing
- Frequency: 4/5 participants
- Severity: High (caused hesitation, one participant entered wrong value)
- Evidence:
  - P1: "I don't know what this means" [PostHog: 1:12]
  - P2: Hovered over hint for 15 seconds [PostHog: 2:34]
  - P4: Left default 10, unsure if correct [PostHog: 1:45]
  - P5: Changed to 0, then back to 10 [PostHog: 3:01]
- Current state: Label "Arrive buffer (min)" + hint explaining concept
- Proposed fix: Rename to "Safety margin (min)" + inline example
```

---

## NEXT STEPS (DO NOT PROCEED WITHOUT REAL DATA)

### ⏳ WAITING FOR: Real User Testing Results

**What I need from you:**
1. **Completed observation forms** for 3-5 participants
2. **PostHog replay URLs** for each session
3. **Participant quotes** (direct or paraphrased)
4. **Completion statistics** (X/Y completed, average time)
5. **Photos/screenshots** of participants using the app (optional, with consent)

**What to report:**
- Number of participants tested
- Number who completed the task
- Number who abandoned (and where)
- Top frustrations mentioned
- Any surprising behaviors
- Mobile vs. desktop differences

---

### After You Provide Real Testing Results:

**Phase 2 — Analysis & Fixes:**
1. I'll analyze all evidence
2. Identify top 3 friction points (ranked by frequency + severity)
3. Document before state (screenshots/descriptions)
4. Propose smallest effective fixes
5. Implement on feature branch
6. Add regression tests
7. Deploy after your approval
8. Document after state (verified improvements)

**Phase 3 — Build 4 Documentation:**
1. Update Product Page with testing results
2. Add before/after evidence
3. Update PRD v4 based on learnings
4. Write Build 4 log (what shipped, what we learned, spending, hours)
5. Prepare submission evidence

---

## CRITICAL REMINDERS

### Do NOT Invent
❌ Fake participants  
❌ Fabricated quotes  
❌ Made-up PostHog sessions  
❌ Imaginary completion rates  
❌ Synthetic friction points

### Do NOT Implement Yet
❌ New features (Today/My Week/My Passes)  
❌ Active journey tracking  
❌ Missed-train recovery  
❌ Authentication or database  
❌ Restricted GTFS publication

### Do Preserve
✅ Privacy (PostHog masking, no personal data)  
✅ Persistence (localStorage, migration)  
✅ Data labels (LIVE/SCHEDULED/DEMO/MOCK)  
✅ Core functionality (planning, countdown, map)  
✅ All 330 passing tests

---

## TESTING TIMELINE ESTIMATE

**Recommended schedule:**
- **Now - Nov 28:** Recruit 3-5 participants, schedule sessions
- **Nov 28-29:** Conduct testing, collect observations
- **Nov 29 PM:** Retrieve PostHog replays, compile evidence
- **Nov 30 AM:** Analyze results, prioritize fixes, implement
- **Nov 30 11AM:** Final verification, deploy
- **Nov 30 12PM:** Submit (deadline)

**Buffer:** 1 day for fixes/deployment (tight but feasible for small UX improvements)

---

## SUBMISSION EVIDENCE PREVIEW

**What Build 4 Track B requires:**

**URLs:**
- Production app: https://building-with-ai-f26.github.io/ip2618-LinkWise/app/
- Product Page: https://building-with-ai-f26.github.io/ip2618-LinkWise/
- Repository: https://github.com/building-with-ai-f26/ip2618-LinkWise

**Track designation:** B (User Experience)

**2-3 sentence summary:** (Will write after testing, example:)
> "Tested LinkWise with 5 NJ→NYC commuters. Top friction: unclear 'Arrive buffer' field (4/5 confused), service dropdown overwhelming (3/5 hesitated), mobile drawer cut off inputs (2/3 mobile users). Fixed by renaming fields, simplifying layout, and improving mobile scrolling."

**Screenshot:** PostHog replays showing fixes (before/after comparison)

---

## FILES PREPARED (Ready to Use)

📄 **BUILD_4_TRACK_B_TESTING_PROTOCOL.md** (This plan)  
📋 **PARTICIPANT_OBSERVATION_TEMPLATE.md** (Print 5 copies)  
🎥 **POSTHOG_REPLAY_GUIDE.md** (Replay retrieval steps)  
✅ **BUILD_4_TRACK_B_PHASE_1_COMPLETE.md** (This summary)

---

## STOPPING HERE ⏸️

**Phase 1 complete. All testing materials ready.**

**Next action:** Conduct real user testing with 3-5 participants and provide results.

**I will NOT:**
- Invent test results
- Implement fixes preemptively
- Modify code without real evidence
- Merge or deploy without approval

**Awaiting:** Your real user testing observations and PostHog replay evidence.

---

**When ready, provide:**
1. Number of participants tested
2. Completion rate (X/Y completed task)
3. Top 3-5 friction points observed
4. Participant quotes
5. PostHog replay URLs

Then I'll proceed to Phase 2 (analysis and fixes).
