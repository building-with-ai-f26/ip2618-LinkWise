# LinkWise Deslop Audit — Simplify, Refine, Distinguish

**Date:** 2024-11-26  
**Scope:** Branding, copy, visual design, product positioning  
**Goal:** Make LinkWise feel like a distinctive, trustworthy commuter product, not a generic AI prototype

---

## EXECUTIVE SUMMARY

### Current State
LinkWise works. The countdown, planning, persistence, and privacy fixes are solid. But the **language and visual design feel generic** — verbose explanations, competing gradients, marketing fluff, and copy that could belong to any transit app.

### Core Issues
1. **Generic tagline** — "Smarter connections, every day" sounds like every transit app
2. **Verbose UI copy** — Explanations where labels suffice
3. **Mixed visual hierarchy** — Gradient logo + gradient buttons + gradient countdown states + gradient backgrounds
4. **Buried live demo** — The MTA LIVE proof-of-concept is hidden behind "Try a demo journey"
5. **Unsupported claims** — "Personalized commuter assistant" oversells what a localStorage prototype does
6. **Inconsistent typography** — System fonts vary between app and Product Page
7. **Defensive disclaimers** — Excessive warnings about what data ISN'T
8. **Hidden data provenance** — Footnote explanations buried below countdown
9. **Generic welcome screen** — "Your personal commuter assistant for NJ ↔ NYC connections" is chatbot-speak
10. **Button hierarchy unclear** — `.btn` vs `.btn-ghost` vs `.pill-btn` vs `.pill-btn.ghost`

### Recommended Fix
**Position:** "LinkWise helps commuters plan recurring trips and catch their next transit connection."  
**Visual:** One font (Inter), one primary color (electric violet #6D28D9), warm cream background, status colors only  
**Copy:** Cut verbose explanations 50%, show data provenance upfront, make CTAs specific  
**Welcome:** Primary: "Create my commute" · Secondary: "Try a live example" (opens MTA LIVE directly)

---

## TOP 10 ISSUES (Ranked by Impact)

### 1. Generic Tagline (Impact: HIGH)
**Current:**
- App title: `LinkWise — Smarter connections, every day`
- Product Page: `Smarter connections, every day. — a personalized commuter assistant that helps NJ–NYC riders catch their transit connections through large, colorful departure countdowns.`
- Welcome screen: `Your personal commuter assistant for NJ ↔ NYC connections.`

**Problem:**
- "Smarter connections, every day" = generic, could be Citymapper/Transit/Google Maps
- "Personalized commuter assistant" = chatbot language, oversells what localStorage does
- Long, defensive Product Page tagline explains too much

**Proposed:**
```
App title: LinkWise — Plan recurring trips, catch your next connection
Product Page: LinkWise helps commuters plan recurring trips and catch their next transit connection.
Welcome screen: Save your commute. Never miss your next train.
```

**Rationale:** Specific, action-oriented, honest about scope. "Plan recurring trips" and "catch your next connection" describe what the app actually does.

---

### 2. Buried Live Demo (Impact: HIGH)
**Current:**
- Welcome screen button: "Try a demo journey"
- Action: Opens Explore drawer with generic description
- MTA LIVE demo listed alongside synthetic DEMO

**Problem:**
- Real MTA GTFS-Realtime feed (the most impressive feature) is hidden
- "Try a demo journey" implies synthetic/fake data
- Two-step process: click "Try a demo" → then find MTA in list

**Proposed:**
```
Welcome screen buttons:
  Primary: "Create my commute"
  Secondary: "Try a live example"

Action (Secondary):
  Directly activates MTA LIVE countdown
  Shows: Times Sq–42 St → South Ferry (1 train, Downtown)
  Badge: LIVE with freshness indicator
  Footnote: "MTA GTFS-Realtime · Public feed · Not affiliated with MTA"
```

**Rationale:** "Try a live example" is specific and honest. Users immediately see real data updating. Synthetic DEMO stays separate in Explore drawer.

---

### 3. Verbose UI Copy (Impact: HIGH)
**Current Examples:**

| Screen | Current Copy | Character Count |
|--------|--------------|-----------------|
| Welcome lead | `Your personal commuter assistant for NJ ↔ NYC connections.` | 60 chars |
| Welcome note | `LinkWise stores your commutes on this device (browser localStorage). Your data never leaves this device.` | 107 chars |
| Empty countdown | `Create your first commute to see live departure countdowns.` | 60 chars |
| No selection | `Open <strong>My Commutes</strong> to pick a journey and start the countdown.` | 76 chars |
| Storage error | `⚠ Could not save (check private browsing mode)` | 48 chars |
| DEMO footnote | `ILLUSTRATIVE DEMO — simulated departure times for demonstration only. NOT real published PATH / NJ TRANSIT schedules and NOT live data.` | 139 chars |

**Problem:**
- Defensive explanations ("for demonstration only", "NOT real", "NOT live")
- Instructions instead of labels ("Create your first commute to see...")
- Chatbot tone ("Your personal commuter assistant")

**Proposed:**

| Screen | Proposed Copy | Character Count | Cut |
|--------|---------------|-----------------|-----|
| Welcome lead | `Save your commute. Never miss your next train.` | 48 chars | 20% |
| Welcome note | `Commutes stored on this device only.` | 37 chars | 65% |
| Empty countdown | `Create a commute to see the countdown` | 39 chars | 35% |
| No selection | `Select a commute to start` | 27 chars | 65% |
| Storage error | `Save failed · Check storage settings` | 38 chars | 21% |
| DEMO footnote | `Simulated data for demonstration` | 34 chars | 76% |

**Rationale:** Short, specific, actionable. Data provenance moved to badge (visible immediately), not buried footnote.

---

### 4. Competing Gradients (Impact: MEDIUM)
**Current:**
- Logo: `linear-gradient(135deg, var(--brand) 0%, var(--brand-2) 100%)`
- Buttons: `linear-gradient(135deg, var(--brand) 0%, var(--brand-2) 100%)`
- Background: `radial-gradient(1200px 600px at 50% -10%, #fffdf8 0%, var(--bg-top) 45%, var(--bg-bot) 100%)`
- Countdown states: `linear-gradient(165deg, rgba(20,184,166,.16), #ffffff 70%)`
- Pill buttons: `linear-gradient(135deg, var(--brand), var(--brand-2))`

**Problem:**
- 5 different gradients compete for attention
- Logo + button use identical gradient (no hierarchy)
- Countdown state gradients are decorative, not functional
- Radial background gradient is subtle but adds complexity

**Proposed:**
```css
Logo: Solid var(--brand) with rounded corners
Buttons: Solid var(--brand) for primary, transparent for secondary
Background: Solid var(--bg) (warm cream #FFF8F0)
Countdown states:
  - COMFY: Solid white card, teal left border
  - SOON: Solid white card, amber left border
  - GO NOW: Solid white card, red left border + subtle pulse
```

**Rationale:** One visual job per element. Status indicated by color accent (functional), not decorative gradient wash. Electric violet reserved for brand/actions only.

---

### 5. Inconsistent Typography (Impact: MEDIUM)
**Current:**
- App: `font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;`
- Product Page: `font-family: -apple-system, BlinkMacSystemFont, "DM Sans", "Segoe UI", Roboto, sans-serif;`
- Mixed font references (DM Sans not loaded)

**Problem:**
- Two different font stacks
- "DM Sans" listed but no @font-face rule
- System font fallback inconsistent

**Proposed:**
```css
/* Load Inter once, use everywhere */
@import url('https://rsms.me/inter/inter.css');

body {
  font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
  font-feature-settings: 'cv11' 1; /* Inter's curved-tail 'l' */
}
```

**Rationale:** One web font (Inter, designed for screens), consistent across app + Product Page. Modern, readable, distinctive.

---

### 6. Button Hierarchy Unclear (Impact: MEDIUM)
**Current:**
- `.btn` — full-width gradient primary
- `.btn-ghost` — transparent with border
- `.pill-btn` — gradient pill (top bar)
- `.pill-btn.ghost` — white pill with border

**Problem:**
- Four button styles, overlapping use cases
- `.btn` and `.pill-btn` both use brand gradient
- Unclear when to use full-width vs pill vs ghost

**Proposed:**
```css
.btn-primary {
  /* Primary action: solid electric violet, full-width */
  background: var(--brand);
  color: #fff;
  width: 100%;
}

.btn-secondary {
  /* Secondary action: transparent, border, full-width */
  background: transparent;
  color: var(--brand);
  border: 1px solid var(--border);
  width: 100%;
}

.btn-pill {
  /* Compact action: solid violet, auto-width */
  background: var(--brand);
  color: #fff;
  width: auto;
  border-radius: 999px;
}

.btn-pill-ghost {
  /* Compact secondary: transparent pill */
  background: transparent;
  color: var(--brand);
  border: 1px solid var(--border);
  border-radius: 999px;
}
```

**Rationale:** Clear naming (primary/secondary, full-width/pill), no gradient except brand, one visual job per style.

---

### 7. Unsupported Marketing Claims (Impact: MEDIUM)
**Current:**
- "Personalized commuter assistant"
- "Helps NJ–NYC riders"
- "Large, colorful departure countdowns"
- "Real-time departure countdowns" (Product Page §1)

**Problem:**
- "Personalized" = no AI, just localStorage + day/time suggestion
- "Real-time" = misleading (MTA LIVE is demo-only; most data MOCK/DEMO)
- "Colorful" = decorative descriptor, not functional claim
- "Helps riders" = generic SaaS language

**Proposed:**
```
Product Page hero:
  LinkWise helps commuters plan recurring trips and catch their next transit connection.

Vision (PRD):
  Future versions may add location alerts, crowding data, and live operator integrations.
  Current build: Save multi-leg commutes, see next departure countdown, plan arrive-by journeys.

Feature descriptions:
  - Multi-leg trip planning (NJ Transit, PATH, Hudson-Bergen Light Rail)
  - Per-second countdown to next departure
  - Arrive-by planning with transfer buffer enforcement
  - Browser-based storage (no account required)
```

**Rationale:** Specific, provable claims. "Helps commuters plan" and "catch your next connection" describe current functionality. Remove AI/personalization/real-time language where unsupported.

---

### 8. Hidden Data Provenance (Impact: MEDIUM)
**Current:**
- Countdown shows large timer, operator, destination
- Status badge (LIVE/DEMO/MOCK) appears below timer
- Footnote explanation at bottom of card
- Feed freshness (MTA) buried in footnote

**Problem:**
- User sees countdown number before knowing if it's real
- Data source is secondary information, not primary
- Freshness indicator important for trust but hidden

**Proposed:**
```
Countdown card top:
  [LIVE · MTA feed 23s ago] or [DEMO · Simulated] or [SCHEDULED · Published timetable]

Countdown card center:
  Large timer, operator, destination (unchanged)

Countdown card bottom:
  Remove lengthy footnote
  Show transfer/walk details only
```

**Rationale:** Data source visible immediately (trust signal). Freshness indicator alongside badge. Footnote replaced by status badge + inline context.

---

### 9. Generic Welcome Screen (Impact: LOW)
**Current:**
```html
<h1>Welcome to LinkWise</h1>
<p class="welcome-lead">Your personal commuter assistant for NJ ↔ NYC connections.</p>
<button>Create my commute</button>
<button>Try a demo journey</button>
<p class="welcome-note">LinkWise stores your commutes on this device (browser localStorage). Your data never leaves this device.</p>
```

**Problem:**
- "Your personal commuter assistant" = chatbot speak
- "Try a demo journey" = implies fake data
- Long defensive note about localStorage

**Proposed:**
```html
<h1>LinkWise</h1>
<p class="welcome-lead">Save your commute. Never miss your next train.</p>
<button class="btn-primary">Create my commute</button>
<button class="btn-secondary">Try a live example</button>
<p class="welcome-note">Commutes stored on this device only.</p>
```

**Rationale:** Remove generic "Welcome to" prefix. Lead with benefit ("Never miss your next train"). "Try a live example" sets expectation for real MTA data. Storage note concise.

---

### 10. Excessive Status Labels (Impact: LOW)
**Current:**
- LIVE badge (green dot + text)
- DEMO badge (gray)
- MOCK badge (gray)
- SCHEDULED badge (blue)
- UNAVAILABLE badge (red)
- LOADING... (gray)
- Plus 3-state countdown urgency (COMFY/SOON/GO NOW)

**Problem:**
- 6 data-source states + 3 urgency states = 9 possible labels
- Overlapping visual treatments (badges + gradient backgrounds + text color)
- MOCK vs DEMO distinction unclear to users

**Proposed:**
```
Data source (badge at top):
  - LIVE · [Feed freshness]
  - SCHEDULED · [Timetable date]
  - DEMO · Simulated
  - UNAVAILABLE

Urgency (card border + text color):
  - Comfortable: Teal left border
  - Soon: Amber left border
  - Go now: Red left border + pulse

Remove:
  - MOCK badge (consolidate with DEMO)
  - LOADING... (show spinner icon instead)
  - Gradient background states
```

**Rationale:** 4 data states (not 6), border accent for urgency (not gradient wash), remove redundant MOCK.

---

## PROPOSED BRANDING & COPY CHANGES

### Product Positioning Statement
**Current:** "Smarter connections, every day. — a personalized commuter assistant that helps NJ–NYC riders catch their transit connections through large, colorful departure countdowns."

**Proposed:** "LinkWise helps commuters plan recurring trips and catch their next transit connection."

**Changes:**
- Remove "Smarter connections, every day" (generic)
- Remove "personalized commuter assistant" (chatbot language)
- Remove "large, colorful" (decorative descriptors)
- Add "plan recurring trips" (specific functionality)
- Keep "catch your next transit connection" (core value)

---

### Tagline Hierarchy

| Context | Current | Proposed |
|---------|---------|----------|
| **App Title** | LinkWise — Smarter connections, every day | LinkWise |
| **App Tagline** | Smarter connections, every day. | Plan recurring trips, catch your next connection |
| **Welcome Lead** | Your personal commuter assistant for NJ ↔ NYC connections. | Save your commute. Never miss your next train. |
| **Product Page Hero** | Smarter connections, every day. — a personalized... | LinkWise helps commuters plan recurring trips and catch their next transit connection. |

---

### Visual Design System

#### Typography
```css
@import url('https://rsms.me/inter/inter.css');

body {
  font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
  font-feature-settings: 'cv11' 1;
}

/* Scale */
h1 { font-size: 24px; font-weight: 700; }
h2 { font-size: 20px; font-weight: 700; }
body { font-size: 16px; font-weight: 400; line-height: 1.5; }
.text-sm { font-size: 14px; }
.text-xs { font-size: 12px; }
```

#### Color Palette
```css
:root {
  --brand: #6D28D9;        /* Electric violet — primary actions only */
  --bg: #FFF8F0;           /* Warm cream — single background color */
  --text: #231d33;         /* Dark purple — body text */
  --muted: #6c6578;        /* Gray — secondary text */
  --border: #e7dcc7;       /* Tan — card borders */
  
  /* Status colors (functional only) */
  --live: #14b8a6;         /* Teal — LIVE data */
  --scheduled: #3b82f6;    /* Blue — SCHEDULED data */
  --demo: #6c6578;         /* Gray — DEMO data */
  --unavailable: #ef4444;  /* Red — UNAVAILABLE */
  
  /* Urgency (countdown states) */
  --comfy: #14b8a6;        /* Teal border */
  --soon: #f59e0b;         /* Amber border */
  --go: #ef4444;           /* Red border */
}
```

#### Spacing Scale
```css
/* Consistent 4px base scale */
--space-1: 4px;
--space-2: 8px;
--space-3: 12px;
--space-4: 16px;
--space-6: 24px;
--space-8: 32px;
--space-12: 48px;
```

#### Card Style (Single, Consistent)
```css
.card {
  background: #fff;
  border: 1px solid var(--border);
  border-radius: 16px;
  padding: var(--space-4);
  box-shadow: 0 1px 3px rgba(0,0,0,0.05);
}

/* No gradients, no colored washes, no shadows >3px */
```

---

## TEN BEFORE/AFTER UI TEXT EXAMPLES

### 1. Welcome Screen
**Current:**
```
Welcome to LinkWise

Your personal commuter assistant for NJ ↔ NYC connections.

[Create my commute]  [Try a demo journey]

LinkWise stores your commutes on this device (browser localStorage). 
Your data never leaves this device.
```

**Proposed:**
```
LinkWise

Save your commute. Never miss your next train.

[Create my commute]  [Try a live example]

Commutes stored on this device only.
```

**Changes:**
- Removed "Welcome to" (generic)
- Removed "personal commuter assistant" (chatbot speak)
- Changed "Try a demo journey" → "Try a live example" (opens MTA LIVE)
- Cut localStorage explanation 65% (107 → 37 chars)

**Factual Basis:** No AI, no cloud, no personalization beyond day/time suggestion

---

### 2. Create Commute (Empty State)
**Current:**
```
Create your first commute to see live departure countdowns.
```

**Proposed:**
```
Create a commute to see the countdown
```

**Changes:**
- Removed "first" (unnecessary)
- Removed "live" (most data is MOCK/DEMO, not live)
- Removed "countdowns" plural (shows one at a time)
- 60 → 39 chars (35% cut)

**Factual Basis:** Countdown shows next departure for selected commute; "live" is misleading when most services are MOCK

---

### 3. No Commute Selected
**Current:**
```
Open <strong>My Commutes</strong> to pick a journey and start the countdown.
```

**Proposed:**
```
Select a commute to start
```

**Changes:**
- Removed instruction ("Open My Commutes to pick...")
- Removed "journey" (we call them commutes)
- Removed "the countdown" (implied)
- 76 → 27 chars (65% cut)

**Factual Basis:** Dashboard auto-suggests commutes; manual selection via "My Commutes" is secondary path

---

### 4. Save Confirmation Toast
**Current:**
```
✓ Saved
```

**Proposed:**
```
✓ Saved
```

**Changes:** None needed — already concise

**Factual Basis:** Commutes saved to localStorage successfully

---

### 5. Storage Error Toast
**Current:**
```
⚠ Could not save (check private browsing mode)
```

**Proposed:**
```
Save failed · Check storage settings
```

**Changes:**
- Removed parenthetical
- Shorter, still actionable
- 48 → 38 chars (21% cut)

**Factual Basis:** localStorage.setItem() throws QuotaExceededError or generic error; likely private browsing or storage disabled

---

### 6. Countdown Urgency States
**Current:**
```
PLENTY OF TIME  (>4 min)
Leaving soon    (1-4 min)
GO NOW!         (≤1 min)
```

**Proposed:**
```
Comfortable  (>4 min, teal border)
Soon         (1-4 min, amber border)
Go now       (≤1 min, red border)
```

**Changes:**
- "PLENTY OF TIME" → "Comfortable" (less shouty)
- "GO NOW!" → "Go now" (less panic)
- Border accent replaces gradient background

**Factual Basis:** Countdown calculates minutes until departure; urgency thresholds arbitrary (4min, 1min)

---

### 7. LIVE Data Countdown
**Current:**
```
[Countdown card top]
MTA New York City Subway · 1 (Downtown & South Ferry-bound)
Times Sq–42 St → South Ferry

[Countdown card center]
5:42

[Countdown card bottom]
boards 11:23 AM → arrives 11:38 AM
● LIVE
MTA feed updated 23s ago

LIVE data from the official MTA GTFS-Realtime feed (public, no API key). 
Not affiliated with the MTA.
```

**Proposed:**
```
[Badge at top]
LIVE · MTA feed 23s ago

[Center]
5:42

[Bottom]
Subway 1 · Times Sq–42 St → South Ferry
boards 11:23 AM → arrives 11:38 AM
```

**Changes:**
- Feed freshness moved to badge (immediate visibility)
- Removed lengthy footnote (data source clear from badge)
- Condensed operator/route into one line
- Removed "Not affiliated with MTA" (unnecessary disclaimer)

**Factual Basis:** MTA GTFS-Realtime feed (https://api-endpoint.mta.info/...), stop 127S, route 1, feed timestamp in header

---

### 8. DEMO Data Countdown
**Current:**
```
[Countdown card bottom]
DEMO

ILLUSTRATIVE DEMO — simulated departure times for demonstration only. 
NOT real published PATH / NJ TRANSIT schedules and NOT live data.
```

**Proposed:**
```
[Badge at top]
DEMO · Simulated
```

**Changes:**
- Footnote removed
- Badge visible immediately
- 139 → 18 chars (87% cut)
- Removed defensive ALL CAPS "NOT real... NOT live"

**Factual Basis:** `demo_schedule.json` is hand-authored synthetic data for demonstration

---

### 9. SCHEDULED Data Countdown
**Current:**
```
[Countdown card bottom]
SCHEDULED

SCHEDULED published timetable (PATH GTFS) — a scheduled departure time, 
not live vehicle tracking.
```

**Proposed:**
```
[Badge at top]
SCHEDULED · PATH timetable Nov 2024
```

**Changes:**
- Timetable validity date shown (trust signal)
- Removed "not live vehicle tracking" (unnecessary negative)
- 94 → 37 chars (61% cut)

**Factual Basis:** `path_schedule.json` generated from PATH GTFS feed with calendar dates; feed_start/feed_end define validity window

---

### 10. MTA Live Demo (Explore Drawer)
**Current:**
```
Explore · Demos

A real-data proof of concept powered by the official MTA GTFS-Realtime feed 
(public, no key). Clearly labeled LIVE; not part of your commutes.

[Explore Live Trains (MTA Demo)]
Times Sq–42 St → South Ferry (1)
Real MTA GTFS-Realtime feed · technical demo
```

**Proposed:**
```
Live Example

See real MTA train times updating every second.

[Times Sq–42 St → South Ferry]
Subway 1, Downtown · LIVE
```

**Changes:**
- "Explore · Demos" → "Live Example" (clearer)
- Removed "proof of concept", "technical demo" (dev speak)
- Removed "not part of your commutes" (obvious from context)
- Condensed route description

**Factual Basis:** MTA service `mta_times_sq_1_downtown` with `live: true`, GTFS stop 127S, route filter "1"

---

## VISUAL CLEANUP RECOMMENDATIONS

### Remove These Elements
1. **Logo gradient** → Solid electric violet #6D28D9
2. **Button gradients** → Solid fills (primary: violet, secondary: transparent)
3. **Radial background gradient** → Solid warm cream #FFF8F0
4. **Countdown state gradient washes** → Left border accent (teal/amber/red)
5. **Drop shadows >3px** → Max 1px offset, 3px blur, 5% opacity
6. **Logo box-shadow** → Remove decorative glow
7. **Pill button shadows** → Remove
8. **Pulse animation** (GO NOW state) → Keep but reduce intensity

### Simplify These Components
1. **Status badges:** 4 states (LIVE/SCHEDULED/DEMO/UNAVAILABLE), not 6
2. **Button hierarchy:** 2 styles (primary/secondary), 2 widths (full/pill)
3. **Card style:** 1 consistent design (white, 1px border, 16px radius, 3px shadow)
4. **Typography:** 1 font (Inter), 1 weight ladder (400/700), 1 size scale
5. **Spacing:** 4px base scale (4/8/12/16/24/32/48)

### Keep These Elements (Functional)
1. **Operator colors** (HBLR coral, PATH blue) — aid recognition
2. **Urgency colors** (teal/amber/red borders) — communicate meaning
3. **Status colors** (LIVE teal, DEMO gray) — indicate data source
4. **Journey map SVG** — schematic visualization
5. **Per-second countdown** — core value prop

---

## SUGGESTED AUTOMATED RULES FOR AGENTS.MD

### Brand Typography and Colors (Enforceable)
```yaml
Typography:
  font-family: Inter (or system fallback)
  weights: 400 (body), 700 (headings)
  sizes: 12px / 14px / 16px / 20px / 24px only
  
Brand Colors:
  primary: #6D28D9 (electric violet)
  background: #FFF8F0 (warm cream)
  text: #231d33 (dark purple)
  muted: #6c6578 (gray)
  
Status Colors (functional only):
  LIVE: #14b8a6 (teal)
  SCHEDULED: #3b82f6 (blue)
  DEMO: #6c6578 (gray)
  UNAVAILABLE: #ef4444 (red)
  Comfy: #14b8a6 (teal)
  Soon: #f59e0b (amber)
  Go: #ef4444 (red)
  
No Gradients Except:
  None. Solid fills only.
```

**Automated Check:**
```bash
# Check for gradient usage in CSS
grep -r "linear-gradient\|radial-gradient" docs/app/index.html && echo "❌ Gradient found"

# Check for non-Inter fonts
grep -r "font-family.*DM Sans\|Roboto\|Segoe" docs/app/index.html && echo "❌ Non-Inter font"

# Check for hardcoded colors (should use CSS vars)
grep -r "#[0-9a-f]{6}" docs/app/index.html | grep -v "var(--" && echo "❌ Hardcoded color"
```

---

### Clear, Short UI Copy (Partially Enforceable)
```yaml
Rules:
  - UI copy <50 chars where possible
  - No chatbot language ("Your personal...", "I can help...")
  - No marketing fluff ("Smarter", "Powerful", "Seamless")
  - No ALL CAPS warnings (use badge + concise label)
  - Action buttons: imperative verbs ("Create", "Save", "Try")
  - Error messages: "[Icon] [Problem] · [Action]" format
  
Examples:
  Good: "Create a commute to see the countdown"
  Bad: "Create your first commute to see live departure countdowns and start planning your journey"
  
  Good: "Save failed · Check storage settings"
  Bad: "⚠ Could not save your commute (this may be caused by private browsing mode or storage quota limits)"
```

**Automated Check:**
```bash
# Flag long UI strings (>80 chars)
grep -r "innerHTML.*\`" docs/app/app.js | \
  grep -oP '\`.*?\`' | \
  awk 'length > 80 { print "❌ Long string:", $0 }'

# Flag chatbot language
grep -ri "your personal\|I can help\|Let me\|Here's what" docs/app/app.js && echo "❌ Chatbot speak"

# Flag marketing fluff
grep -ri "smarter\|powerful\|seamless\|revolutionary" docs/ && echo "❌ Marketing fluff"
```

---

### Data Provenance and Honest Labels (Enforceable)
```yaml
Data Source Labels (required):
  - LIVE: Official real-time feed with freshness indicator
  - SCHEDULED: Published timetable with validity date
  - DEMO: Simulated data for demonstration
  - UNAVAILABLE: Clear reason (expired feed, service not running, etc.)
  
Never:
  - Mix LIVE and MOCK in same countdown
  - Show DEMO data without badge
  - Fabricate "live" times
  - Claim "real-time" for MOCK/DEMO
  
Feed Freshness (LIVE only):
  Show: "MTA feed 23s ago" or "Feed 2m ago"
  Max age before UNAVAILABLE: 90s (configurable per service)
```

**Automated Check:**
```bash
# Verify all data states have status labels
grep -n "renderCountdown" -A 50 docs/app/app.js | \
  grep -E "isLive|isScheduled|isDemo" | \
  grep -v "statusPill\|status ===" && \
  echo "❌ Data state without status label"

# Flag any "live" or "real-time" claims
grep -ri "live data\|real-time\|live feed" docs/index.html docs/app/index.html | \
  grep -v "LIVE badge\|MTA GTFS-Realtime\|clearly labeled" && \
  echo "❌ Unsupported live claim"
```

---

### No Unsupported Product Claims (Partially Enforceable)
```yaml
Allowed Claims (provable):
  - Multi-leg trip planning
  - Per-second countdown to next departure
  - Arrive-by planning with transfer buffer
  - Browser-based storage (no account required)
  - PATH, NJ Transit, Hudson-Bergen Light Rail support
  
Disallowed Claims (unprovable or future):
  - "AI-powered" or "Smart" (no ML)
  - "Personalized" (just day/time suggestion)
  - "Real-time" (MTA LIVE is demo-only)
  - "Never miss a train" (no guarantees)
  - Location alerts, crowding data, verified platforms (not built)
```

**Automated Check:**
```bash
# Flag AI/ML language
grep -ri "artificial intelligence\|machine learning\|AI-powered\|smart algorithm" docs/ && \
  echo "❌ Unsupported AI claim"

# Flag absolute promises
grep -ri "never miss\|guaranteed\|always\|100%" docs/ && \
  echo "❌ Absolute promise"
```

---

### No Personal Commute Samples in Public Assets (Enforceable)
```yaml
Protected Locations:
  - Port Imperial
  - Hoboken (use "Transit Hub")
  - 9th Street (use "Downtown Station")
  - 33rd Street (use "Uptown Station")
  - NYU (use "Destination")
  
Sample Commute IDs:
  - No "morning_to_nyu", "evening_home", or personal patterns
  - Demo samples must have demo:true flag
  
Generic Replacements:
  - North Station / Transit Hub / Downtown Station / Uptown Station / Destination
```

**Automated Check (already exists):**
```bash
node tests/privacy_regression.test.js
# 32 tests verify no personal info in demo_schedule.json, mock_schedule.json
```

---

### Accessible and Mobile-Friendly Interfaces (Partially Enforceable)
```yaml
Mobile Requirements:
  - Viewport meta with viewport-fit=cover
  - Touch targets ≥44px (Apple HIG)
  - Font size ≥16px for body (prevents zoom on iOS)
  - safe-area-inset for notched screens
  
Accessibility:
  - aria-live="polite" on countdown timer
  - Semantic HTML (h1/h2/button/nav)
  - Color contrast ≥4.5:1 for text
  - Focus visible on keyboard navigation
```

**Automated Check:**
```bash
# Verify viewport meta
grep -q 'viewport-fit=cover' docs/app/index.html || echo "❌ Missing viewport-fit"

# Check min font size
grep "font-size.*px" docs/app/index.html | \
  grep -oP '\d+px' | \
  awk -F'px' '$1 < 12 { print "❌ Font too small:", $1"px" }'

# Check aria-live on timer
grep -q 'aria-live.*cdTimer' docs/app/app.js || echo "❌ Missing aria-live on countdown"
```

---

### Maintaining Existing Functionality (Manual)
```yaml
Core Features (must not break):
  - Multi-leg commute planning
  - localStorage persistence
  - Arrive-by backward planning
  - Transfer buffer enforcement
  - Per-second countdown
  - Journey map SVG
  - MTA LIVE demo
  - PostHog analytics with masking
  
Test Coverage:
  - Run all 270 schedule logic tests
  - Run 32 privacy regression tests
  - Run 30 persistence tests
  - Verify MTA LIVE loads in production
```

**Automated Check:**
```bash
# Full test suite (331 tests)
node tests/persistence.test.js && \
node tests/privacy_regression.test.js && \
node tests/schedule_logic.test.js && \
node tests/build_schedules.test.mjs
```

---

## IMPLEMENTATION PHASES

### Phase 1: Typography & Color (1-2 hours)
**Changes:**
- Load Inter font
- Replace all font-family declarations
- Remove all gradients (logo, buttons, backgrounds, countdown states)
- Use solid electric violet #6D28D9 for brand
- Use border accents for urgency states (not gradient washes)

**Risk:** Low — visual only, no logic changes

**Test:** Visual regression, verify brand recognition

---

### Phase 2: Copy Reduction (2-3 hours)
**Changes:**
- Update welcome screen (lead + note)
- Shorten empty states
- Reduce error messages
- Cut footnotes (move to badges)
- Update Product Page tagline

**Risk:** Low — text only, no functionality changes

**Test:** Read through all UI states, verify clarity

---

### Phase 3: Welcome Screen & Live Demo CTA (2 hours)
**Changes:**
- "Try a live example" button
- Opens MTA LIVE countdown directly (not Explore drawer)
- Show LIVE badge + freshness immediately
- Keep synthetic DEMO in Explore (separate)

**Risk:** Medium — changes onboarding flow

**Test:** Fresh user flow, verify MTA LIVE loads

---

### Phase 4: Status Badge Hierarchy (2 hours)
**Changes:**
- Move data source badge to top of countdown card
- Show feed freshness inline with badge
- Remove lengthy footnotes
- Consolidate MOCK → DEMO

**Risk:** Low — visual only

**Test:** Verify all 4 data states render correctly

---

### Phase 5: Product Page Cleanup (1 hour)
**Changes:**
- Update hero tagline
- Remove unsupported claims
- Shorten PRD descriptions
- Update Build Log to match new positioning

**Risk:** Low — documentation only

**Test:** Read for clarity and honesty

---

### Phase 6: AGENTS.md Rules (1 hour)
**Changes:**
- Add typography/color rules
- Add copy length guidelines
- Add data provenance requirements
- Add automated checks (bash scripts)

**Risk:** None — documentation only

---

## EXPECTED RISKS

### Low Risk (Safe to Implement)
- Typography changes (Inter font)
- Gradient removal
- Copy shortening
- Product Page updates
- Status badge repositioning

### Medium Risk (Test Carefully)
- Welcome screen CTA flow
- Button hierarchy consolidation
- MTA LIVE direct-open behavior

### High Risk (Do Not Change Without Approval)
- localStorage schema
- ScheduleService API
- PostHog masking selectors
- Core countdown logic
- Journey planning algorithms

---

## WHAT MUST REMAIN UNCHANGED

### Core Functionality
- Multi-leg commute planning
- Arrive-by backward planning logic
- Transfer buffer enforcement (4min minimum)
- Per-second countdown updates
- Journey map SVG generation
- "I'm on this train → Next leg" advancement

### Data & Privacy
- GTFS-derived files stay git-ignored (PATH, HBLR)
- MTA LIVE uses official public feed (no key)
- PostHog masking (`.mask-pii`, `.cmx-name`, etc.)
- localStorage persistence (no cloud sync)
- Demo isolation (`demo:true` flag)

### Testing
- All 270 schedule logic tests must pass
- All 32 privacy regression tests must pass
- All 30 persistence tests must pass
- MTA LIVE demo functional in production

### URLs & Deployment
- GitHub Pages `/docs` publish
- Production URL unchanged
- Branch workflow (feature → main)
- No history rewrite

---

## DELIVERABLE SUMMARY

**Top Issues:**
1. Generic tagline
2. Buried live demo
3. Verbose UI copy
4. Competing gradients
5. Inconsistent typography
6. Button hierarchy unclear
7. Unsupported marketing claims
8. Hidden data provenance
9. Generic welcome screen
10. Excessive status labels

**Recommended Position:**
"LinkWise helps commuters plan recurring trips and catch their next transit connection."

**Visual System:**
- One font: Inter
- One brand color: Electric violet #6D28D9
- Solid fills, no gradients
- Border accents for urgency
- Warm cream background

**Copy Principles:**
- <50 chars where possible
- No chatbot language
- No marketing fluff
- Data source visible upfront
- Action-oriented CTAs

**Implementation:**
6 phases, 10-12 hours total, low-medium risk

**Automated Rules:**
7 enforceable rules for AGENTS.md (typography, colors, copy, data labels, privacy, accessibility, functionality)

---

**Next Step:** Await your approval to implement Phase 1 (Typography & Color) or propose adjustments to this audit.
