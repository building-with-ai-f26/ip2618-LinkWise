# PostHog Session Replay Retrieval Guide

**Project:** LinkWise User Testing (Track B)  
**PostHog URL:** https://us.posthog.com/

---

## QUICK ACCESS

1. **Log in:** https://us.posthog.com/
2. **Navigate:** Left sidebar → "Session recordings" (or "Recordings")
3. **Filter:** Set date range to your testing period

---

## FINDING PARTICIPANT SESSIONS

### Method 1: By Date/Time
1. Set date range to testing day(s)
2. Look for sessions with:
   - Domain: `building-with-ai-f26.github.io/ip2618-LinkWise`
   - Duration: ~5-15 minutes (typical task completion)
   - Activity: Multiple page views, form interactions

### Method 2: By Event
1. Click "Events" filter
2. Add filter: `viewed_live_countdown` (if participant tried MTA LIVE demo)
3. This captures participants who explored the live example

### Method 3: By Page Path
1. Click "Filter recordings"
2. Add condition: Visited page → `/ip2618-LinkWise/app/`
3. Add condition: Session duration → Greater than 2 minutes

---

## IDENTIFYING YOUR PARTICIPANTS

**Match sessions to participants by:**
- **Timestamp:** Compare to your testing schedule
- **Device:** Mobile vs. Desktop (check viewport size in replay)
- **Behavior:** Did they complete the task? (Look for "My Commutes" activity)

**TIP:** Watch first 30 seconds of each session to confirm it's your participant

---

## KEY REPLAY FEATURES

### Dead Clicks
**What:** Clicks that didn't trigger any action  
**How to find:** PostHog highlights them with red dots  
**Why it matters:** Shows where users expected something to happen but nothing did

### Rage Clicks
**What:** Multiple rapid clicks on the same element  
**How to find:** PostHog flags these automatically  
**Why it matters:** Indicates frustration (button not responding, loading too slow)

### Console Errors
**What:** JavaScript errors during session  
**How to find:** Click "Console" tab in replay player  
**Why it matters:** May explain broken features or failed saves

### Network Issues
**What:** Failed API calls or slow loading  
**How to find:** Click "Network" tab in replay player  
**Why it matters:** Could cause countdown to show "UNAVAILABLE" or save failures

---

## PRIVACY MASKING CHECK

### What Should Be Masked
✓ Commute names (user-entered text)  
✓ Station names in "My Commutes" drawer  
✓ Destination labels in countdown  
✓ Any personal info in form fields

### What Should Be Visible
✓ Button clicks  
✓ Dropdown selections  
✓ Page navigation  
✓ Countdown timer numbers  
✓ Generic UI labels

### How to Check
1. Watch replay of a saved commute
2. Look for user-entered text → Should show `***` or be blurred
3. If you see actual commute names clearly, **masking is broken**

**Current masking selector:**
```
.mask-pii, .cmx-name, .cmx-route, .cmx-confirm, 
.featured-label strong, .cd-leg, .jsum-k, .jp-leg, .cd-map
```

---

## EXPORT REPLAY URLS

### For Each Participant Session

**Format:**
```
Participant P[ID]: https://us.posthog.com/project/[PROJECT]/replay/[SESSION_ID]
```

**How to get the URL:**
1. Open the replay
2. Copy URL from browser address bar
3. Paste into your observation notes

**TIP:** Add timestamp markers for key moments:
```
P1: https://us.posthog.com/project/12345/replay/abcd-1234
  - [0:34] Opened onboarding
  - [1:12] Paused on "Arrive buffer" field
  - [2:45] Saved commute successfully
```

---

## COMMON ISSUES & SOLUTIONS

### "No recordings found"
**Causes:**
- User declined recording (opt-out banner)
- Private browsing mode (localStorage disabled)
- PostHog script blocked by ad blocker
- Session was <10 seconds (PostHog minimum)

**Solution:**
- Check if user clicked "Decline recording" in privacy banner
- Ask participant to disable ad blocker and retry
- For future tests: remind participants to use standard browser window

### "Recording is incomplete"
**Causes:**
- User closed tab mid-session
- Browser crashed
- Network connectivity issues

**Solution:**
- Partial replays are still valuable
- Note the dropout point in your observations

### "Can't see form inputs"
**Causes:**
- `maskAllInputs: true` in PostHog config (intentional)
- Input fields are blurred for privacy

**Solution:**
- This is expected behavior
- You should still see clicks, dropdowns, and button presses
- If you need to see input values, ask participant to describe what they typed

---

## ANALYSIS CHECKLIST

For each replay, note:

**Completion:**
- [ ] Did they complete the task?
- [ ] Where did they abandon (if applicable)?

**Friction points:**
- [ ] Dead clicks (where?)
- [ ] Rage clicks (what element?)
- [ ] Long pauses (what step?)
- [ ] Backtracking (from where to where?)

**Errors:**
- [ ] Console errors (what?)
- [ ] Failed network calls (which?)
- [ ] UI breaking (how?)

**Success moments:**
- [ ] What worked smoothly?
- [ ] What did they complete without hesitation?

**Mobile-specific (if applicable):**
- [ ] Touch targets too small?
- [ ] Text overflow or cut off?
- [ ] Drawer/sheet scrolling issues?
- [ ] Keyboard covering inputs?

---

## EXPORT DATA

### For Your Report

**Summary table:**
| P# | Device | Duration | Completed? | Key Issue | Replay URL |
|----|--------|----------|------------|-----------|------------|
| P1 | iPhone | 8:34 | ✓ | Confused by "Arrive buffer" | [Link] |
| P2 | Desktop | 12:10 | ✗ | Abandoned at service selection | [Link] |
| P3 | Android | 6:45 | ✓ | None - smooth | [Link] |

**Top friction points (by frequency):**
1. Issue X — 4/5 participants (Replay: P1, P2, P4, P5)
2. Issue Y — 3/5 participants (Replay: P1, P3, P5)
3. Issue Z — 2/5 participants (Replay: P2, P3)

---

## POSTHOG PROJECT INFO

**Project:** LinkWise  
**Token:** `phc_nC3wqKwauh3i3c4JAT2mxivyRa87XozwNwSRGJFZaDpL` (PUBLIC - safe to expose)  
**API Host:** `https://us.i.posthog.com`  
**Dashboard:** Session recordings → Filter by domain/date  

---

**Questions? Check PostHog docs:** https://posthog.com/docs/session-replay
