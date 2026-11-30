# Build 4 Track B: User Experience Testing Protocol

**Deadline:** Monday, November 30, 2026 at noon ET  
**Track:** B (User Experience Evaluation)  
**Production URL:** https://building-with-ai-f26.github.io/ip2618-LinkWise/app/  
**Product Page:** https://building-with-ai-f26.github.io/ip2618-LinkWise/  
**Current Commit:** `eb7b14b` (Deslop Refinement deployed Nov 27, 2026)

---

## CURRENT PRODUCTION STATUS

### Live Features
✅ Inter typography, electric violet #6D28D9 branding  
✅ Welcome screen: "Create my commute" + "Try a live example" (opens MTA LIVE directly)  
✅ Multi-leg commute creation (up to multiple legs)  
✅ Arrive-by planning with transfer buffer enforcement  
✅ Per-second countdown timer  
✅ Journey map visualization  
✅ localStorage persistence (browser-local only)  
✅ Demo journey: Port Imperial → Hoboken Terminal → 33rd Street → Destination (clearly labeled SIMULATED)  
✅ MTA LIVE demo: Times Sq → South Ferry (real GTFS-Realtime feed)

### PostHog Configuration
✅ **Project:** LinkWise (US Cloud)  
✅ **Token:** `phc_nC3wqKwauh3i3c4JAT2mxivyRa87XozwNwSRGJFZaDpL`  
✅ **Session Replay:** Enabled (with opt-out control)  
✅ **Privacy Masking:** `.mask-pii, .cmx-name, .cmx-route, .cmx-confirm, .featured-label strong, .cd-leg, .jsum-k, .jp-leg, .cd-map`  
✅ **Captured Events:** `viewed_live_countdown` (MTA LIVE demo)  
✅ **Tester Notice:** Privacy banner with "Decline recording" option

### Available Services (Mock Data)
```
HBLR (Hudson-Bergen Light Rail):
  - Port Imperial → Hoboken Terminal (Southbound)
  - Hoboken Terminal → Port Imperial (Northbound)

PATH:
  - Hoboken Terminal → 33rd Street (Uptown-bound)
  - 9th Street → Hoboken Terminal (Transit Hub-bound)

MTA Subway (LIVE):
  - Times Sq–42 St → South Ferry (Downtown, 1 train)
```

### Known Limitations
⚠️ **Services limited:** Only 5 routes available (2 HBLR, 2 PATH, 1 MTA LIVE)  
⚠️ **No reverse PATH route:** Cannot create Hoboken → 9th Street journeys (only 9th → Hoboken available)  
⚠️ **No WTC or Newport routes:** Limited to specific corridor  
⚠️ **Times are MOCK:** PATH/HBLR times are illustrative examples, not real schedules  
⚠️ **Arrive-by walking time:** Defaults to 0, users must manually enter walk time  
⚠️ **No location detection:** Users must manually select origin/destination  
⚠️ **No date picker:** Assumes today's date and selected weekdays  
⚠️ **Mobile layout:** Not fully tested on small screens

---

## USER TESTING TASK

### Primary Task
**"Imagine you commute between New Jersey and New York several days a week. Open LinkWise, create and save a recurring commute, and find out when you should leave to catch your next connection."**

### Starting Point
Participants should:
1. Start from the **Product Page** (https://building-with-ai-f26.github.io/ip2618-LinkWise/)
2. Navigate to the app independently
3. Work without coaching or hints
4. Use their own devices (mobile or desktop)

### Success Criteria
✅ Participant creates a commute with at least one leg  
✅ Participant saves the commute  
✅ Participant sees a countdown showing when to leave  
✅ Participant understands whether the data is real or simulated

### Expected Workflow
```
1. Land on Product Page
2. Click "Try LinkWise →" button
3. See welcome screen
4. Click "Create my commute"
5. Fill out onboarding form:
   - Commute name (e.g. "Morning to work")
   - Recurring days (default: Mon-Fri)
   - Scheduling mode (Arrive by / Fixed / Next available)
   - If Arrive-by: Target time, buffer, walk time
   - Leg 1: Select service (e.g. HBLR Port Imperial → Hoboken)
   - Optional: Add leg 2 (e.g. PATH Hoboken → 33rd St)
6. Click "Save commute"
7. See countdown timer with departure time
8. Understand when to leave
```

---

## PARTICIPANT RECRUITMENT

### Target Profile
- **Age:** 18+ (NYU students, friends, family)  
- **Commute experience:** Currently commutes or has commuted regularly  
- **Location:** Familiar with NJ→NYC transit (preferred) or similar multi-leg commutes  
- **Tech literacy:** Can use smartphone/computer independently  
- **Not in class:** External to NYU Stern Building with AI course

### Sample Size
**3-5 participants** (minimum 3 for valid patterns)

### Informed Consent
Participants must be told:
1. **Purpose:** "We're testing a transit planning app to improve its usability."
2. **Task:** "Create and save a recurring commute, then find when you should leave."
3. **Recording:** "Your session will be recorded via PostHog for analysis. You can decline recording."
4. **Privacy:** "Commute names and destinations are masked in recordings."
5. **Time:** "Should take 5-10 minutes."
6. **Compensation:** (If any — specify or note "none")

### Recruitment Script
```
Hi [Name],

I'm testing a transit planning app I built for my NYU AI course. 
Would you be willing to try creating a commute and giving me feedback? 
It should take 5-10 minutes.

Your session will be recorded (you can opt out), but your personal 
info is masked. You can use real or imaginary commute details.

Interested? I'll send you a link and a simple task.

Thanks!
Isabella
```

---

## OBSERVATION TEMPLATE

### Participant Information
```
Participant ID: P[1-5]
Date/Time: [YYYY-MM-DD HH:MM]
Device: [iPhone/Android/Desktop - Browser]
Prior NJ/NY transit experience: [Yes/No - Brief description]
PostHog Session ID: [To be retrieved from PostHog after session]
```

### Task Completion
```
✓ or ✗ for each step:

[ ] Navigated from Product Page to app
[ ] Saw welcome screen
[ ] Clicked "Create my commute"
[ ] Filled in commute name
[ ] Selected recurring days
[ ] Chose scheduling mode
[ ] Selected at least one service leg
[ ] Saved commute successfully
[ ] Saw countdown timer
[ ] Understood when to leave
[ ] Understood data source (MOCK/LIVE/DEMO)

Overall completion: [Complete / Partial / Abandoned]
Time to completion: [X minutes, or N/A if abandoned]
```

### Friction Points (Observed)
```
Where did the participant hesitate, backtrack, or seem confused?

1. [Timestamp/Step] - [Observation]
   Example: "1:34 - Paused on 'Arrive buffer' field, hovered over hint, still looked uncertain"

2. [Timestamp/Step] - [Observation]

3. [Timestamp/Step] - [Observation]

Errors or failed attempts:
- [Describe any errors, misclicks, or incorrect selections]

Mobile-specific issues (if applicable):
- [Layout problems, unresponsive buttons, text too small, etc.]
```

### Verbalized Confusion
```
What did the participant say aloud or ask?

1. "[Direct quote or paraphrase]"
   Context: [What they were trying to do]

2. "[Quote]"
   Context: [Context]

3. "[Quote]"
   Context: [Context]
```

### Participant Feedback (Post-Task)
```
Ask after the task:

1. "What was the hardest part?"
   Response: [Direct quote]

2. "Was anything confusing or unclear?"
   Response: [Direct quote]

3. "Did you trust the departure times shown?"
   Response: [Direct quote]

4. "Would you use this for a real commute?" [Yes/No/Maybe]
   Why: [Explanation]

Additional comments:
[Any unsolicited feedback or observations]
```

### PostHog Session Replay
```
Session URL: [To be retrieved from PostHog dashboard]
Key moments (timestamps in replay):
- [XX:XX] - [Event, e.g. "opened onboarding sheet"]
- [XX:XX] - [Event, e.g. "clicked wrong service dropdown"]
- [XX:XX] - [Event, e.g. "abandoned and closed tab"]

Masked elements visible in replay: [Yes/No - check if masking worked]
Events captured: [List any custom events fired]
```

---

## CURRENT WORKFLOW LIMITATIONS

### 1. Available Routes (Constrained)
**Limitation:** Only 5 service routes available:
- HBLR: Port Imperial ↔ Hoboken Terminal (both directions)
- PATH: Hoboken → 33rd St (Uptown), 9th St → Hoboken
- MTA: Times Sq → South Ferry (LIVE demo only)

**Missing common routes:**
- PATH Hoboken → World Trade Center
- PATH 33rd St → Hoboken (reverse direction)
- NJ Transit Rail (Hoboken → Penn Station)
- Light Rail to Newport, Pavonia, etc.

**User impact:**
- Participants may want to create routes not supported
- May assume app is broken if their route isn't listed
- May not understand difference between MOCK/DEMO/LIVE data

---

### 2. Onboarding Complexity
**Fields in "Create my commute" form:**
1. Commute name (text input)
2. Recurring days (7 toggle buttons)
3. Scheduling mode (dropdown: Arrive-by / Fixed / Next available)
4. **If Arrive-by selected:**
   - Target arrival time (time picker)
   - Arrive buffer in minutes (number input, default 10)
   - Walking time in minutes (number input, default 0)
5. For each leg:
   - Service dropdown (5 options, long names)
   - Departure preference (Next available / specific time)
6. "+ Add leg" button (for multi-leg journeys)
7. Save / Cancel buttons

**Potential friction:**
- **Too many fields** for first use (11+ inputs for arrive-by with 1 leg)
- **"Arrive buffer" not explained** (hint present but long)
- **Walking time defaults to 0** (users may forget to set it)
- **Service names are technical** (e.g. "hblr_port_imperial_to_hoboken" in dropdown label)
- **No visual preview** of selected route until after save
- **No validation feedback** (can save with empty name)

---

### 3. Unclear Data Sources
**Current labeling:**
- Footnote: "PATH / Hudson-Bergen Light Rail legs use SCHEDULED published times when available; other legs use illustrative MOCK data."
- After saving: Countdown shows DEMO/MOCK/LIVE badge

**Potential confusion:**
- Users may not read footnote before saving
- "SCHEDULED published times when available" is vague (when are they available?)
- Distinction between DEMO/MOCK/SCHEDULED unclear
- No indication during creation whether times will be real or illustrative

---

### 4. Mobile Usability Concerns
**Untested on mobile:**
- Onboarding sheet (bottom drawer) may cover key inputs
- Dropdown menus with long service names may be hard to read
- Day toggle buttons may be too small (touch targets)
- Time pickers may trigger mobile keyboard issues
- Countdown timer font size may be too large on small screens

**Known mobile issues:**
- No hamburger menu collapse for top bar
- Drawer close button may be hard to reach on tall phones
- Sheet may not scroll properly on short screens

---

### 5. No Guidance for Empty States
**If user clicks wrong button:**
- "Try a live example" → Opens MTA LIVE countdown immediately (may confuse users expecting tutorial)
- "Explore" → Shows only MTA LIVE demo (no explanation of what Explore is for)

**If user creates impossible route:**
- No feedback if transfer is infeasible (e.g. 2-min window for 4-min buffer)
- Countdown may show "UNAVAILABLE" without explanation
- No suggestion to adjust times or add buffer

---

## POSTHOG REPLAY RETRIEVAL CHECKLIST

### How to Access Replays
1. **Log in to PostHog:** https://us.posthog.com/
2. **Navigate to Session Recordings:** Left sidebar → "Recordings"
3. **Filter by date:** Set date range to testing period
4. **Identify sessions:**
   - Look for sessions with activity on `building-with-ai-f26.github.io/ip2618-LinkWise`
   - Duration ~5-15 minutes (typical task completion time)
   - Check for `viewed_live_countdown` events (if participants tried MTA LIVE)

### Key Replay Features to Check
✓ **Masked elements:** Verify commute names, destinations are hidden (should show `***`)  
✓ **Console errors:** Check browser console for JavaScript errors during session  
✓ **Network failures:** Look for failed API calls or missing resources  
✓ **Dead clicks:** PostHog highlights clicks that didn't trigger actions  
✓ **Rage clicks:** Multiple rapid clicks on same element (indicates frustration)  
✓ **Session duration:** Compare to expected 5-10 minute task time

### Export Replay URLs
For each participant session:
```
Participant P[ID]: https://us.posthog.com/project/[PROJECT_ID]/replay/[SESSION_ID]

Timestamp markers:
- [00:XX] Landed on Product Page
- [00:XX] Opened app
- [00:XX] Started creating commute
- [00:XX] Saved/abandoned
- [00:XX] Saw countdown / left site
```

### Common Replay Issues
- **Short sessions (<1 min):** Likely bounced, check Product Page conversion
- **No recording:** User declined recording or private browsing mode
- **Incomplete masking:** Check if masking selector needs update
- **Missing events:** Custom events may not have fired (check console)

---

## TESTING SCHEDULE

### Pre-Testing (Before recruiting)
- [ ] Verify production is live (commit `eb7b14b`)
- [ ] Check PostHog dashboard is accessible
- [ ] Test session recording on own device (verify masking works)
- [ ] Prepare participant recruitment message
- [ ] Print/prepare observation templates

### During Testing (Per participant)
- [ ] Send participant the Product Page URL
- [ ] Send the task description
- [ ] Observe session (screen share, in-person, or watch replay after)
- [ ] Take notes using observation template
- [ ] Record completion status and time
- [ ] Ask post-task questions
- [ ] Retrieve PostHog session ID

### Post-Testing (After all participants)
- [ ] Compile all observation notes
- [ ] Export all PostHog replay URLs
- [ ] Identify patterns across participants
- [ ] Rank friction points by frequency and severity
- [ ] Document evidence (screenshots, quotes, timestamps)
- [ ] Report findings to Isabella

---

## ANALYSIS FRAMEWORK (For Phase 2)

### Top Friction Point Criteria
Rank issues by:
1. **Frequency:** How many participants encountered it? (3/5 = high, 1/5 = low)
2. **Severity:** Did it block task completion? (Abandoned = critical, Hesitated = minor)
3. **Impact:** Does it affect core workflow? (Can't save commute = high, Typo = low)

### Evidence Requirements
For each friction point, document:
- **Observation:** What we saw (direct quotes, timestamps)
- **PostHog proof:** Replay URLs showing the issue
- **Hypothesis:** Why it's happening (e.g. "Field label unclear")
- **Proposed fix:** Smallest change to address it (e.g. "Rename label to X")
- **Before state:** Screenshot or description of current UI
- **After state:** Mockup or description of fixed UI

### Fix Prioritization
**Must-fix (blocking task completion):**
- Errors that prevent saving
- Confusing flows that cause abandonment
- Mobile layout breaking core features

**Should-fix (causes hesitation):**
- Unclear labels or instructions
- Missing feedback or validation
- Unnecessary complexity

**Nice-to-fix (minor polish):**
- Typos or inconsistent wording
- Visual alignment issues
- Non-critical missing features

---

## DELIVERABLE TO ISABELLA (After Testing)

### Testing Summary
```
Participants: [X tested, Y completed task]
Devices: [X mobile, Y desktop]
Average completion time: [X minutes]
Completion rate: [X/Y = Z%]
```

### Top 3 Friction Points (Ranked)
```
#1: [Issue name]
  - Frequency: [X/Y participants affected]
  - Severity: [Critical/High/Medium/Low]
  - Evidence: [PostHog replay URL, quotes, observations]
  - Current state: [Description/screenshot]
  - Proposed fix: [Specific change]

#2: [Issue name]
  - [Same structure]

#3: [Issue name]
  - [Same structure]
```

### PostHog Replay Links
```
P1: [URL] - [Completion status] - [Key issue observed]
P2: [URL] - [Completion status] - [Key issue observed]
P3: [URL] - [Completion status] - [Key issue observed]
...
```

### Participant Quotes (Most Revealing)
```
"[Quote about confusion]" - P[ID], [Context]
"[Quote about success]" - P[ID], [Context]
"[Quote about trust/data]" - P[ID], [Context]
```

### Recommended Fixes (Prioritized)
```
Priority 1 (Must-fix):
- [Fix description]
- [Fix description]

Priority 2 (Should-fix):
- [Fix description]

Priority 3 (Nice-to-fix):
- [Fix description]
```

---

## STOP HERE

**Do not proceed to Phase 2 (fix implementation) until real testing results are provided.**

**Next step:** Conduct actual user testing with 3-5 real participants and compile observations using this protocol.
