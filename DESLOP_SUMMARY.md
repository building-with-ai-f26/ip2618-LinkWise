# LinkWise Deslop — Executive Summary

**Goal:** Make LinkWise feel like a distinctive, trustworthy commuter product, not a generic AI prototype

---

## ONE-SENTENCE RECOMMENDATION

Replace verbose explanations and competing gradients with **one font (Inter)**, **one brand color (electric violet)**, **short UI copy**, and **data provenance visible upfront**.

---

## TOP 3 CHANGES (Highest Impact)

### 1. NEW POSITIONING STATEMENT
**Current:** "Smarter connections, every day. — a personalized commuter assistant that helps NJ–NYC riders..."

**Proposed:** "LinkWise helps commuters plan recurring trips and catch their next transit connection."

**Why:** Specific, honest, action-oriented. Removes generic SaaS language and unsupported "AI/personalized" claims.

---

### 2. LIVE EXAMPLE UPFRONT
**Current:** Welcome button "Try a demo journey" → opens Explore drawer → find MTA in list

**Proposed:** Welcome button "Try a live example" → directly opens MTA LIVE countdown (Times Sq → South Ferry, 1 train)

**Why:** Most impressive feature (real GTFS-Realtime) is currently hidden. "Live example" sets correct expectation.

---

### 3. CUT VERBOSE COPY 50%
**Examples:**

| Screen | Current (chars) | Proposed (chars) | Cut |
|--------|----------------|------------------|-----|
| Welcome lead | 60 | 48 | 20% |
| Welcome note | 107 | 37 | 65% |
| Empty countdown | 60 | 39 | 35% |
| DEMO footnote | 139 | 34 | 76% |

**Why:** LinkWise is not a chatbot. Short, specific instructions > defensive explanations.

---

## VISUAL CLEANUP

### Remove
- ❌ Logo gradient → Solid electric violet
- ❌ Button gradients → Solid fills
- ❌ Background gradient → Solid warm cream
- ❌ Countdown state gradients → Left border accents (teal/amber/red)
- ❌ Drop shadows >3px
- ❌ 5 competing gradients

### Keep (Functional)
- ✅ Operator colors (HBLR coral, PATH blue)
- ✅ Urgency colors (teal/amber/red borders)
- ✅ Status colors (LIVE teal, DEMO gray)
- ✅ Journey map SVG
- ✅ Per-second countdown

---

## BRAND SYSTEM

**Typography:** Inter (one font, all screens)  
**Primary Color:** Electric violet #6D28D9  
**Background:** Warm cream #FFF8F0  
**Status Colors:** Teal/Blue/Gray/Red (functional only)

**No gradients. No decorative shadows. No marketing fluff.**

---

## BEFORE/AFTER EXAMPLES

### Welcome Screen
**Before:**
```
Welcome to LinkWise
Your personal commuter assistant for NJ ↔ NYC connections.
[Create my commute]  [Try a demo journey]
LinkWise stores your commutes on this device (browser localStorage). 
Your data never leaves this device.
```

**After:**
```
LinkWise
Save your commute. Never miss your next train.
[Create my commute]  [Try a live example]
Commutes stored on this device only.
```

---

### DEMO Data Footnote
**Before:**
```
ILLUSTRATIVE DEMO — simulated departure times for demonstration only. 
NOT real published PATH / NJ TRANSIT schedules and NOT live data.
```

**After:**
```
[Badge at top] DEMO · Simulated
```

---

### LIVE Data Countdown
**Before:**
```
[Bottom of card]
● LIVE
MTA feed updated 23s ago
LIVE data from the official MTA GTFS-Realtime feed (public, no API key). 
Not affiliated with the MTA.
```

**After:**
```
[Badge at top] LIVE · MTA feed 23s ago

[Bottom of card]
Subway 1 · Times Sq–42 St → South Ferry
```

---

## IMPLEMENTATION PLAN

**6 Phases · 10-12 hours · Low-Medium Risk**

1. **Typography & Color** (1-2h) — Inter font, remove gradients
2. **Copy Reduction** (2-3h) — Shorten all UI text 50%
3. **Welcome & Live CTA** (2h) — "Try a live example" → MTA LIVE
4. **Status Badges** (2h) — Data source visible upfront
5. **Product Page** (1h) — Remove unsupported claims
6. **AGENTS.md Rules** (1h) — Enforceable guidelines

---

## AUTOMATED RULES (AGENTS.MD)

### Typography
```bash
# Check for gradients
grep -r "linear-gradient" docs/app/index.html && echo "❌ Gradient found"

# Check for non-Inter fonts
grep "font-family.*DM Sans\|Roboto" docs/ && echo "❌ Non-Inter font"
```

### Copy
```bash
# Flag long UI strings (>80 chars)
grep -r "innerHTML.*\`" docs/app/app.js | \
  grep -oP '\`.*?\`' | \
  awk 'length > 80 { print "❌ Long string" }'

# Flag chatbot language
grep -ri "your personal\|I can help" docs/app/app.js && echo "❌ Chatbot speak"
```

### Data Provenance
```bash
# Verify LIVE/DEMO/SCHEDULED labels
grep -n "isLive\|isScheduled\|isDemo" docs/app/app.js | \
  grep -v "statusPill" && echo "❌ Missing status label"
```

---

## WHAT STAYS UNCHANGED

✅ Multi-leg planning logic  
✅ Arrive-by backward planning  
✅ Transfer buffer enforcement  
✅ localStorage persistence  
✅ PostHog privacy masking  
✅ All 270 schedule tests  
✅ All 32 privacy tests  
✅ MTA LIVE demo functionality  
✅ Restricted GTFS file protections

---

## RISKS

**Low Risk:**
- Typography (Inter font)
- Gradient removal
- Copy shortening
- Product Page updates

**Medium Risk:**
- Welcome screen CTA flow
- Button hierarchy consolidation

**High Risk (Do Not Touch):**
- localStorage schema
- ScheduleService API
- PostHog masking selectors
- Core countdown logic

---

## NEXT STEP

**Awaiting your approval to:**
1. Implement Phase 1 (Typography & Color)
2. Modify proposed changes
3. Skip deslop and proceed with other features

**Full audit:** `DESLOP_AUDIT.md` (10 issues, 10 before/after examples, 6 implementation phases, 7 automated rules)
