# BUILD 4 TRACK B — READY TO TEST

**Date:** Sunday, November 29, 2026, 1:15 PM ET  
**Deadline:** Monday, November 30, 2026, 12:00 PM ET  
**Time Remaining:** ~22.75 hours

---

## DECISION CONFIRMED ✅

**NO-GO on MTA multi-leg connections for Build 4.**

**Rationale:**
- MTA implementation: 22-28 hours required
- Track B testing: 8-14 hours required
- Total needed: 30-42 hours
- Time available: ~23 hours
- **Conclusion:** Cannot complete both; prioritize mandatory Track B requirements

---

## MTA RESEARCH STATUS

**Correctness Gate:** ✅ PASSED (all 10 tests passing)

**Preserved for Build 5:**
- MTA_FINAL_CORRECTNESS_REPORT.md (16 KB) — Complete verification with live feed examples
- MTA_CORRECTNESS_TESTS.js (7.6 KB) — 10 automated tests (all passing)
- MTA_CORRECTNESS_GATE_REPORT.md (12 KB) — Initial investigation and stop ID mapping
- MTA_CONNECTION_FEASIBILITY_INVESTIGATION.md (25 KB) — Original feasibility study

**Value:** Proves MTA connections are technically sound and ready to implement post-deadline.

---

## BUILD 4 TRACK B PLAN

### Immediate Deliverables (Created)

1. ✅ **BUILD_4_TRACK_B_REVISED_PROTOCOL.md** — Testing protocol matching current app functionality
2. ✅ **BUILD_4_EVIDENCE_TRACKER.md** — Concise evidence collection template for 3-5 participants

### Testing Task (Revised)

> "Create and save a recurring commute using LinkWise's supported NJ/NY demo route, then find your next departure and explain what the countdown means."

**Key Change:** No claim that simulated times are real departures. Honest representation of demo data.

---

## TESTING PROTOCOL HIGHLIGHTS

### Participant Requirements
- 3-5 people outside Building with AI class
- Their own smartphone (iOS/Android)
- 15-20 minutes per session
- Think-out-loud uncoached observation

### Evidence Collection
- Timestamped friction points
- Direct quotes (verbatim)
- PostHog replay URLs
- Task completion status
- Debrief answers
- Severity assessment (Critical/Major/Minor)

### Analysis Method
1. Run all 3-5 sessions
2. Review PostHog replays
3. Tally friction point frequency
4. Rank by (frequency × severity)
5. Identify TOP 3 issues
6. Propose evidence-based fixes

---

## TIMELINE (22.75 Hours Remaining)

### Sunday Evening (6 hours: 1pm-7pm)
- **1:00-2:00 PM:** Recruit 3-5 participants (texts, calls, confirmations)
- **2:00-5:00 PM:** Run testing sessions (15-20 min each + breaks)
- **5:00-7:00 PM:** Review PostHog replays, initial observations

### Sunday Night (4 hours: 7pm-11pm)
- **7:00-8:00 PM:** Tally friction points, rank by frequency + severity
- **8:00-9:00 PM:** Identify TOP 3 with evidence (quotes + replays)
- **9:00-11:00 PM:** Design small, testable fixes

### Monday Early Morning (6 hours: 12am-6am)
- **12:00-4:00 AM:** Implement TOP 3 fixes (approved by you first)
- **4:00-5:00 AM:** Run regression tests (verify 349/349 still passing)
- **5:00-6:00 AM:** Manual verification, mobile testing

### Monday Morning (5 hours: 6am-11am)
- **6:00-8:00 AM:** Document before/after evidence (screenshots, metrics)
- **8:00-9:00 AM:** Update PRD v4 with UX findings
- **9:00-10:00 AM:** Create Build 4 implementation report
- **10:00-11:00 AM:** Final verification, prepare deployment

### Monday Late Morning (1 hour: 11am-12pm)
- **11:00-11:30 AM:** Deploy to production (with approval)
- **11:30-12:00 PM:** Final submission prep, submit on time

**Contingency Buffer:** 1 hour built into Monday morning

---

## CURRENT PRODUCTION STATE

### App URL
https://building-with-ai-f26.github.io/ip2618-LinkWise/app/

### Status: READY FOR TESTING ✅

**What Works:**
- Welcome screen for first-time visitors
- Create/save/delete custom commutes
- Port Imperial → Hoboken demo route (DEMO data)
- Times Square → South Ferry live example (MTA LIVE)
- Large per-second countdown with status badges
- "I'm on this train → Next leg" progression
- Privacy masking (PostHog configured)
- Save confirmation toasts
- Persistent storage with error handling

**Test Results:** 349/349 passing (100%)
- 196 schedule logic tests
- 30 persistence tests
- 31 privacy regression tests
- 31 build verification tests
- 61 final validation tests

**Latest Commit:** 46044bb (Nov 28, 2026) — Pre-testing fix deployed

---

## GIT COMMIT REQUIREMENT ✅

**Requirement:** Commits on 2 different days outside class

**Current Status:** SATISFIED (commits on 7 different days)

**Recent Commits:**
- Nov 28, 2026 (Thursday) — Pre-testing fix
- Nov 26, 2026 (Tuesday) — Deslop refinement + Privacy/persistence
- Nov 23, 2026 (Saturday) — Build 3 security + DEMO
- Nov 22, 2026 (Friday) — Build 3 UI/UX + schedules
- Nov 15, 2026 (Friday) — Build 2 live API + analytics
- Nov 12, 2026 (Tuesday) — Initial LinkWise deployment
- Nov 08, 2026 (Friday) — Repository setup

**Additional Commits Planned:**
- Nov 29, 2026 (Sunday) — MTA research preservation + Track B setup
- Nov 30, 2026 (Monday) — Track B fixes + final Build 4 deployment

---

## CONSTRAINTS (Do NOT Violate)

### During Testing
- ❌ No deployment of changes until after user observations collected
- ❌ No MTA multi-leg implementation
- ❌ No invented participants, quotes, or PostHog recordings
- ❌ No publishing restricted PATH/HBLR data
- ❌ No breaking existing saved commutes

### During Fix Implementation
- ✅ Small, targeted changes only (based on evidence)
- ✅ Preserve all 349 passing tests
- ✅ Maintain privacy protections (PostHog masking)
- ✅ Preserve localStorage compatibility
- ✅ Get approval before deploying

### Documentation
- ✅ Use real participant observations only
- ✅ Include PostHog replay URLs with timestamps
- ✅ Quote participants verbatim (in quotes)
- ✅ Rank friction by evidence (frequency × severity)
- ✅ Show before/after metrics for fixes

---

## TRACK B DELIVERABLES CHECKLIST

### Before Testing
- [x] Testing protocol revised (BUILD_4_TRACK_B_REVISED_PROTOCOL.md)
- [x] Evidence tracker created (BUILD_4_EVIDENCE_TRACKER.md)
- [ ] 3-5 participants recruited
- [ ] PostHog access verified
- [ ] Testing environment prepared

### During Testing
- [ ] 3-5 uncoached sessions completed
- [ ] Evidence tracker filled (timestamped observations)
- [ ] Direct quotes captured (verbatim)
- [ ] PostHog replay URLs collected
- [ ] Debrief answers recorded

### After Testing
- [ ] All replays reviewed
- [ ] Friction points tallied by frequency
- [ ] TOP 3 ranked by (frequency × severity)
- [ ] Fixes designed (small, testable, evidence-based)
- [ ] Fixes approved by you

### Implementation
- [ ] TOP 3 fixes implemented
- [ ] Regression tests passing (349/349)
- [ ] Manual verification complete
- [ ] Before/after evidence captured

### Documentation
- [ ] PRD v4 updated with UX findings
- [ ] Build 4 implementation report created
- [ ] Before/after screenshots/metrics documented
- [ ] Git commits on Nov 29 + Nov 30

### Deployment
- [ ] Approved for production deploy
- [ ] Deployed to GitHub Pages
- [ ] Production verification complete
- [ ] Submission materials ready

---

## NEXT STEPS (Immediate)

### 1. Participant Recruitment (Next 1 Hour)

**Send to 5-7 people (expect 3-5 to confirm):**

```
Subject: Quick app testing help? (15-20 min)

Hey! I'm testing a new NYC/NJ commuter app and need 3-5 people 
to try it out. Would you have 15-20 minutes today (Sunday) to 
help me test it on your phone?

No prep needed—just trying out the app and thinking out loud 
about what you see. I'll watch you use it and take notes.

Can offer [coffee/snack/eternal gratitude] in return! 😊

Times available: [insert 3-hour block Sunday afternoon/evening]

Let me know!
```

**Target:** Friends, family, roommates, coworkers who commute in NYC/NJ area

### 2. Verify PostHog Access

1. Open PostHog: https://posthog.com/
2. Navigate to Recordings
3. Confirm you can filter by date/time
4. Test replay playback
5. Copy a sample replay URL format

### 3. Prepare Testing Environment

- [ ] Quiet space for 3-5 sessions
- [ ] Evidence tracker ready (digital or printed)
- [ ] Timer for session duration
- [ ] Notepad for real-time observations
- [ ] Phone charged, app URL bookmarked

### 4. Run Practice Session (Optional, 10 Minutes)

- Ask a friend to try the task (doesn't count as official participant)
- Practice silent observation (no helping)
- Test evidence tracker format
- Confirm PostHog is recording

---

## WHAT TO DO AFTER TESTING

**DO NOT IMPLEMENT FIXES YET.**

Instead, complete the evidence tracker and report back with:

1. ✅ Completed BUILD_4_EVIDENCE_TRACKER.md (all participants)
2. ✅ PostHog replay URLs (one per participant)
3. ✅ Initial TOP 3 friction points (your draft analysis)
4. ✅ Proposed fixes (brief description, not code yet)

**I will review your findings and approve fixes before you implement.**

This ensures:
- Fixes are evidence-based (not assumptions)
- Changes are small and testable
- We don't break existing functionality
- We prioritize correctly (highest impact first)

---

## QUESTIONS BEFORE STARTING?

**Confirm you have:**
1. [ ] Protocol understood (BUILD_4_TRACK_B_REVISED_PROTOCOL.md)
2. [ ] Evidence tracker ready (BUILD_4_EVIDENCE_TRACKER.md)
3. [ ] Recruitment plan (who to ask, when to run sessions)
4. [ ] PostHog access verified
5. [ ] Testing environment prepared

**If unclear, ask now. If ready, begin recruitment.**

---

## CURRENT STATUS

🟢 **READY TO BEGIN TRACK B USER TESTING**

**Next Action:** Recruit 3-5 participants and run uncoached testing sessions

**Stop Point:** After testing complete, before implementing fixes

**Report Back With:** Completed evidence tracker + PostHog replay URLs + draft TOP 3

---

**⏸️ STOPPED — Awaiting confirmation that you're ready to recruit participants and begin testing.**

**Once you've completed testing sessions, return with the filled evidence tracker and I'll help you identify fixes.**
