# BUILD 4 TRACK B — REVISED TESTING PROTOCOL

**Date:** Sunday, November 29, 2026  
**Deadline:** Monday, November 30, 12:00 PM ET  
**App URL:** https://building-with-ai-f26.github.io/ip2618-LinkWise/app/

---

## TESTING OBJECTIVE

Observe 3-5 real users interacting with LinkWise to identify friction points in the core "save a commute → find next departure → understand countdown" workflow.

---

## PARTICIPANT REQUIREMENTS

- **Who:** 3-5 people outside the Building with AI class
- **Suggested:** Friends, family, roommates, coworkers who commute in NYC/NJ area
- **Device:** Their own smartphone (iOS or Android)
- **Time:** 15-20 minutes per session
- **Compensation:** Optional (coffee, snack, thank you)

---

## BEFORE THE SESSION

### Setup (5 minutes)

1. **Clear existing data:** Open the app → Menu (☰) → "Clear all data" (if option exists, otherwise skip)
2. **Verify PostHog:** Check that session recording is enabled (Settings → Privacy → "Session recording: ON")
3. **Note start time:** Record timestamp for PostHog filtering later

### What NOT to Do

- ❌ Don't explain what LinkWise does
- ❌ Don't show them how to use it
- ❌ Don't interrupt or guide them through the task
- ❌ Don't tell them what the countdown means
- ❌ Don't apologize for bugs or missing features

---

## THE TESTING TASK

### Hand them your phone and say:

> "I'm testing a new commuter app called LinkWise. Your task is to **create and save a recurring commute** using one of the demo routes available, then **find your next departure and explain what the countdown means to you.**
>
> Please **think out loud** as you go—tell me what you're seeing, what you expect to happen, and any confusion you feel.
>
> There are no wrong answers. I'm testing the app, not you."

### Additional Guidance (only if they ask):

- **"What's a demo route?"** → "The app shows some example transit routes. Pick one that makes sense to you."
- **"Should I use a real commute I take?"** → "Use whatever the app offers. It's okay if it's not your actual route."
- **"What if something doesn't work?"** → "That's useful feedback. Tell me what you expected."

---

## DURING THE SESSION

### Your Role: Silent Observer

**Observe WITHOUT helping:**
- Watch where they tap, scroll, hesitate
- Note confused expressions, re-reading text
- Listen to what they say out loud
- Do NOT guide them unless they're completely stuck for >60 seconds

**If they're stuck (>60 seconds):**
- Ask: "What are you trying to do right now?"
- Ask: "What would you expect to see/happen next?"
- Offer minimal hint: "Try looking at the top/bottom of the screen" (not specific directions)

**Record in real-time:**
- Timestamp when they hesitate (e.g., "2:30 - confused by 'My Commutes' drawer")
- Direct quotes (e.g., "I don't know if this is a real train or fake")
- Failed attempts (e.g., "Tapped 'Explore' expecting to create new commute")

---

## EVIDENCE TRACKER (Use During Session)

**Copy this template for each participant:**

```
PARTICIPANT #__
Device: [ iOS / Android ]
Start Time: ___:___ PM
PostHog Session: [will add replay URL after session]

TASK PROGRESS:
[ ] Opened app
[ ] Found "Create new commute" (or equivalent)
[ ] Selected demo route
[ ] Saved commute
[ ] Found next departure countdown
[ ] Explained what countdown means

FRICTION POINTS (timestamp + observation):
1. 
2. 
3. 

DIRECT QUOTES:
- "..."
- "..."

WHAT WORKED WELL:
- 
- 

FINAL QUESTION: "On a scale of 1-5, how likely would you use this app daily?" ___/5
Reason: "..."

COMPLETION TIME: ___ minutes
TASK COMPLETED: [ Yes / No / Partially ]
```

---

## AFTER THE SESSION

### Debrief Questions (2-3 minutes)

1. **"What do you think this app is for?"** (Check if they understood the purpose)
2. **"What was the most confusing part?"** (Direct friction identification)
3. **"Would you use this for your actual commute? Why or why not?"** (Value assessment)
4. **"What would you change about it?"** (Open feedback)

### PostHog Replay Retrieval

1. Go to PostHog → Recordings
2. Filter by time range (session start time ± 30 minutes)
3. Find recording matching participant's device (look for iOS vs Android user agent)
4. Copy replay URL
5. Add to evidence tracker

---

## EVIDENCE COLLECTION CHECKLIST

For each participant, collect:

- ✅ Completed evidence tracker (timestamped observations)
- ✅ PostHog replay URL
- ✅ Task completion status (yes/no/partial)
- ✅ Direct quotes (verbatim, in quotes)
- ✅ Debrief answers
- ✅ Overall severity assessment (critical / major / minor)

---

## POST-TESTING ANALYSIS

### After ALL sessions complete:

1. **Review PostHog replays** (watch each in full, note additional friction not observed live)
2. **Tally friction points** (count how many participants hit the same issue)
3. **Rank by severity:**
   - **Critical:** Prevented task completion (blocked user)
   - **Major:** Caused significant confusion or wrong action
   - **Minor:** Caused hesitation but user recovered

4. **Identify TOP 3:**
   - Rank by: (frequency × severity)
   - Require: Evidence from multiple participants + PostHog replay confirmation
   - Result: 3 specific, fixable issues with clear before/after metrics

---

## SAMPLE FRICTION POINT (Good Evidence)

```
FRICTION #1: Unclear distinction between demo and live data

Frequency: 4/5 participants
Severity: MAJOR (caused wrong assumptions about data accuracy)

Evidence:
- P1 (2:15): "Wait, is this showing real trains right now?" [hesitated 15s]
- P2 (1:40): "I don't know if I can trust these times" [tapped DEMO badge, confused]
- P3 (3:00): Said "I'll check this against Google Maps to see if it's accurate"
- P4 (1:20): "So this is like...practice mode? Or real?"

PostHog Evidence:
- P1: https://posthog.com/replay/xyz123 @ 2:15 (taps DEMO badge 3x)
- P2: https://posthog.com/replay/abc456 @ 1:40 (re-reads footnote 2x)

Current State: 
- DEMO badge exists but small, below fold
- Footnote text: "Simulated demo corridor..." (technical language)

Proposed Fix:
- Larger, persistent DEMO indicator in countdown header
- Simpler language: "Demo Route" instead of "Simulated demo corridor"
- Add "What's a demo route?" help tooltip

Expected Impact: 
- Reduce "is this real?" questions from 4/5 → 0/5
- Increase confidence in app purpose
```

---

## SUBMISSION REQUIREMENTS (Track B)

Must document in final Build 4 report:

1. ✅ **Testing Protocol** (this document)
2. ✅ **Evidence Tracker** (3-5 completed templates)
3. ✅ **PostHog Replay URLs** (one per participant, timestamped)
4. ✅ **Top 3 Friction Points** (ranked, evidence-backed)
5. ✅ **Before/After Fixes** (what changed, why, evidence it worked)
6. ✅ **Updated PRD v4** (incorporating UX findings)
7. ✅ **Build 4 Implementation Log** (Track B section)
8. ✅ **Git Commits on 2 Days** (verify with `git log --oneline`)

---

## TIMELINE (Remaining 22 Hours)

**Sunday Evening (6 hours):**
- Recruit participants (1 hour)
- Run 3-5 sessions (3 hours)
- Review PostHog replays (2 hours)

**Monday 12am-6am (6 hours):**
- Identify top 3 friction points (1 hour)
- Implement fixes (4 hours)
- Test fixes (1 hour)

**Monday 6am-11:30am (5.5 hours):**
- Document before/after evidence (2 hours)
- Update PRD v4 (1 hour)
- Final verification (1 hour)
- Deploy (0.5 hour)
- Contingency buffer (1 hour)

**Monday 11:30am-12:00pm (0.5 hour):**
- Final submission prep
- Submit on time

---

## QUESTIONS TO ANSWER BEFORE STARTING

1. ✅ Current app URL accessible? (verify on phone)
2. ✅ PostHog recording enabled? (check Settings → Privacy)
3. ✅ Participants recruited? (3-5 confirmed)
4. ✅ Evidence tracker ready? (printed or digital)
5. ✅ Testing environment quiet? (minimize distractions)

---

## CONSTRAINTS (Do NOT Violate)

- ❌ No invented participants, quotes, or findings
- ❌ No deployment of changes until after testing + approval
- ❌ No publishing restricted PATH/HBLR data
- ❌ No new MTA multi-leg implementation
- ❌ No changing localStorage schema without migration
- ❌ No breaking existing saved commutes

---

**READY TO BEGIN?**

Confirm:
1. 3-5 participants recruited
2. Evidence tracker prepared
3. PostHog access verified
4. This protocol understood

Then run the sessions and report back with completed evidence trackers.

**STOP HERE — Await real participant observations before proceeding.**
