# LinkWise Deslop — Visual Comparison

**Key Screens: Current vs Proposed**

---

## WELCOME SCREEN

### Current
```
┌─────────────────────────────────────────┐
│                                         │
│  🟣 (gradient logo)  LinkWise          │
│                      Smarter connec-   │
│                      tions, every day. │
│                                         │
│  ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━   │
│                                         │
│  Welcome to LinkWise                    │
│                                         │
│  Your personal commuter assistant for   │
│  NJ ↔ NYC connections.                 │
│                                         │
│  ┌───────────────────────────────────┐ │
│  │  Create my commute    (gradient)  │ │
│  └───────────────────────────────────┘ │
│                                         │
│  ┌───────────────────────────────────┐ │
│  │  Try a demo journey   (ghost)     │ │
│  └───────────────────────────────────┘ │
│                                         │
│  LinkWise stores your commutes on this  │
│  device (browser localStorage). Your    │
│  data never leaves this device.         │
│                                         │
└─────────────────────────────────────────┘
```

### Proposed
```
┌─────────────────────────────────────────┐
│                                         │
│  🟣 (solid)  LinkWise                  │
│              Plan recurring trips,     │
│              catch your next           │
│              connection                │
│                                         │
│  ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━   │
│                                         │
│  LinkWise                               │
│                                         │
│  Save your commute.                     │
│  Never miss your next train.            │
│                                         │
│  ┌───────────────────────────────────┐ │
│  │  Create my commute    (solid)     │ │
│  └───────────────────────────────────┘ │
│                                         │
│  ┌───────────────────────────────────┐ │
│  │  Try a live example   (ghost)     │ │
│  └───────────────────────────────────┘ │
│                                         │
│  Commutes stored on this device only.   │
│                                         │
└─────────────────────────────────────────┘
```

**Changes:**
- Tagline: "Smarter connections" → "Plan recurring trips, catch your next connection"
- Heading: Removed "Welcome to" prefix
- Lead: "Your personal commuter assistant..." → "Save your commute. Never miss your next train."
- CTA: "Try a demo journey" → "Try a live example"
- Note: 107 chars → 37 chars (65% cut)
- Logo: Gradient → Solid violet
- Buttons: Gradient → Solid fills

---

## COUNTDOWN CARD — LIVE DATA

### Current
```
┌─────────────────────────────────────────┐
│          (teal gradient wash)           │
│                                         │
│  MTA New York City Subway               │
│  1 (Downtown & South Ferry-bound)       │
│  Times Sq–42 St → South Ferry          │
│                                         │
│           PLENTY OF TIME                │
│                                         │
│               5:42                      │
│                                         │
│  boards 11:23 AM → arrives 11:38 AM    │
│                                         │
│  ● LIVE                                 │
│  MTA feed updated 23s ago               │
│                                         │
│  ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━   │
│                                         │
│  LIVE data from the official MTA        │
│  GTFS-Realtime feed (public, no API     │
│  key). Not affiliated with the MTA.     │
│                                         │
│  [Journey map SVG]                      │
│  [Trip timeline]                        │
│                                         │
└─────────────────────────────────────────┘
```

### Proposed
```
┌─────────────────────────────────────────┐
│  LIVE · MTA feed 23s ago          ┃     │  ← Teal left border
│                                    ┃     │     (not gradient wash)
│               5:42                 ┃     │
│                                    ┃     │
│  Subway 1 · Times Sq–42 St →      ┃     │
│  South Ferry                       ┃     │
│                                    ┃     │
│  boards 11:23 AM → arrives 11:38   ┃     │
│                                    ┃     │
│  [Journey map SVG]                 ┃     │
│  [Trip timeline]                   ┃     │
│                                    ┃     │
└─────────────────────────────────────────┘
```

**Changes:**
- Data source badge moved to top (immediate visibility)
- Feed freshness inline with badge
- Removed "PLENTY OF TIME" headline (noise)
- Removed lengthy footnote (redundant with badge)
- Gradient wash → Solid white card with teal left border
- Operator/route condensed to one line
- Border accent indicates urgency (not gradient)

---

## COUNTDOWN CARD — DEMO DATA

### Current
```
┌─────────────────────────────────────────┐
│          (teal gradient wash)           │
│                                         │
│  Hudson-Bergen Light Rail               │
│  Southbound toward Transit Hub          │
│  North Station → Transit Hub           │
│                                         │
│           PLENTY OF TIME                │
│                                         │
│               12:34                     │
│                                         │
│  boards 08:15 AM → arrives 08:22 AM    │
│                                         │
│  DEMO                                   │
│                                         │
│  ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━   │
│                                         │
│  ILLUSTRATIVE DEMO — simulated          │
│  departure times for demonstration      │
│  only. NOT real published PATH / NJ     │
│  TRANSIT schedules and NOT live data.   │
│                                         │
│  [Journey map SVG]                      │
│  [Trip timeline]                        │
│                                         │
└─────────────────────────────────────────┘
```

### Proposed
```
┌─────────────────────────────────────────┐
│  DEMO · Simulated                 ┃     │  ← Gray left border
│                                    ┃     │
│               12:34                ┃     │
│                                    ┃     │
│  Light Rail · North Station →     ┃     │
│  Transit Hub                       ┃     │
│                                    ┃     │
│  boards 08:15 AM → arrives 08:22   ┃     │
│                                    ┃     │
│  [Journey map SVG]                 ┃     │
│  [Trip timeline]                   ┃     │
│                                    ┃     │
└─────────────────────────────────────────┘
```

**Changes:**
- Data source badge at top: "DEMO · Simulated"
- Removed 139-char defensive footnote
- Removed "ILLUSTRATIVE DEMO — ... NOT real ... NOT live"
- Gradient wash → Solid white with gray border
- Operator name shortened: "Hudson-Bergen Light Rail" → "Light Rail"

---

## COUNTDOWN URGENCY STATES

### Current (Gradient Washes)
```
Comfortable (>4 min):
┌─────────────────────────────┐
│  (teal gradient wash)       │
│  PLENTY OF TIME             │
│  5:42                       │
└─────────────────────────────┘

Soon (1-4 min):
┌─────────────────────────────┐
│  (amber gradient wash)      │
│  Leaving soon               │
│  2:17                       │
└─────────────────────────────┘

Go Now (≤1 min):
┌─────────────────────────────┐
│  (red gradient wash + pulse)│
│  GO NOW!                    │
│  0:34                       │
└─────────────────────────────┘
```

### Proposed (Border Accents)
```
Comfortable (>4 min):
┌─────────────────────────────┐
│                        ┃    │  ← Teal border
│  5:42                  ┃    │
│                        ┃    │
└─────────────────────────────┘

Soon (1-4 min):
┌─────────────────────────────┐
│                        ┃    │  ← Amber border
│  2:17                  ┃    │
│                        ┃    │
└─────────────────────────────┘

Go Now (≤1 min):
┌─────────────────────────────┐
│                        ┃    │  ← Red border + pulse
│  0:34                  ┃    │
│                        ┃    │
└─────────────────────────────┘
```

**Changes:**
- Gradient wash → Solid white card
- Urgency indicated by left border color (teal/amber/red)
- Removed shouty headlines ("PLENTY OF TIME", "GO NOW!")
- Border + color = functional (not decorative)
- Pulse animation kept for GO NOW state (reduced intensity)

---

## BUTTONS

### Current (4 Styles)
```css
.btn (gradient primary):
┌─────────────────────────────────┐
│  🟣 Create my commute (gradient)│
└─────────────────────────────────┘

.btn-ghost (transparent):
┌─────────────────────────────────┐
│  🟣 Try a demo journey (border) │
└─────────────────────────────────┘

.pill-btn (gradient pill):
┌──────────────────────┐
│  🟣 My Commutes (gr) │
└──────────────────────┘

.pill-btn.ghost (white pill):
┌──────────────────────┐
│  🟣 Explore (border) │
└──────────────────────┘
```

### Proposed (2 Styles × 2 Widths)
```css
.btn-primary (solid):
┌─────────────────────────────────┐
│  🟣 Create my commute (solid)   │
└─────────────────────────────────┘

.btn-secondary (transparent):
┌─────────────────────────────────┐
│  🟣 Try a live example (border) │
└─────────────────────────────────┘

.btn-pill (solid pill):
┌──────────────────────┐
│  🟣 My Commutes      │
└──────────────────────┘

.btn-pill-ghost (transparent pill):
┌──────────────────────┐
│  🟣 Explore          │
└──────────────────────┘
```

**Changes:**
- Gradient → Solid fills
- Clear naming: primary/secondary (not .btn/.btn-ghost)
- 4 styles → 2 styles × 2 widths
- Consistent hierarchy

---

## LOGO

### Current
```
┌──────────────────┐
│  🟣 (gradient)   │  ← Linear gradient #7c3aed → #9d4bff
│  🟣 (glow)       │  ← Box-shadow glow
│  L               │
└──────────────────┘
```

### Proposed
```
┌──────────────────┐
│  🟣 (solid)      │  ← Solid #6D28D9
│  L               │
└──────────────────┘
```

**Changes:**
- Gradient → Solid electric violet
- Removed decorative glow (box-shadow)
- Same shape, same letter, cleaner

---

## PRODUCT PAGE TAGLINE

### Current
```
LinkWise

Smarter connections, every day. — a personalized 
commuter assistant that helps NJ–NYC riders catch 
their transit connections through large, colorful 
departure countdowns.
```

### Proposed
```
LinkWise

LinkWise helps commuters plan recurring trips and 
catch their next transit connection.
```

**Changes:**
- Removed "Smarter connections, every day" (generic)
- Removed "personalized commuter assistant" (chatbot speak)
- Removed "large, colorful" (decorative descriptors)
- Added "plan recurring trips" (specific functionality)
- 160 chars → 90 chars (44% cut)

---

## COLOR PALETTE CONSOLIDATION

### Current (8+ Colors)
```
Backgrounds:
  --bg-top: #fdf8ef
  --bg-bot: #f5ead6
  --card: #ffffff
  --card-2: #f7f0e3

Brand:
  --brand: #7c3aed (violet)
  --brand-2: #9d4bff (lighter violet for gradients)

Operators:
  --hblr: #fb7185 (coral)
  --path: #3b82f6 (blue)

Status:
  --success: #14b8a6 (teal)
  --comfy: #14b8a6 (duplicate)
  --soon: #f59e0b (amber)
  --go: #ef4444 (red)
```

### Proposed (6 Colors)
```
Backgrounds:
  --bg: #FFF8F0 (single warm cream)

Brand:
  --brand: #6D28D9 (electric violet — primary actions only)

Operators (functional):
  --hblr: #fb7185 (coral — Hudson-Bergen Light Rail)
  --path: #3b82f6 (blue — PATH)

Status (functional):
  --live: #14b8a6 (teal — LIVE data)
  --scheduled: #3b82f6 (blue — SCHEDULED data)
  --demo: #6c6578 (gray — DEMO data)
  --unavailable: #ef4444 (red — UNAVAILABLE)
  
Urgency (functional):
  --comfy: #14b8a6 (teal border)
  --soon: #f59e0b (amber border)
  --go: #ef4444 (red border)
```

**Changes:**
- 2 background colors → 1 (no gradient needed)
- 2 brand colors → 1 (no gradient needed)
- Removed duplicate --success/--comfy
- All colors have functional purpose (not decorative)

---

## TYPOGRAPHY SCALE

### Current (Inconsistent)
```
App:
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif

Product Page:
  font-family: -apple-system, BlinkMacSystemFont, "DM Sans", "Segoe UI", Roboto, sans-serif
  (DM Sans not loaded)

Sizes: Mixed (12px, 12.5px, 13px, 13.5px, 14px, 15px, 16px, 19px, 20px, 24px, 36px)
```

### Proposed (Consistent)
```
All screens:
  @import url('https://rsms.me/inter/inter.css');
  font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;

Sizes (5-step scale):
  h1: 24px / 700
  h2: 20px / 700
  body: 16px / 400
  small: 14px / 400
  xs: 12px / 400
```

**Changes:**
- One font (Inter) everywhere
- DM Sans removed
- 11 font sizes → 5 (predictable scale)
- 2 weights (400/700)

---

## SUMMARY OF VISUAL CHANGES

| Element | Current | Proposed | Why |
|---------|---------|----------|-----|
| **Logo** | Gradient + glow | Solid violet | Cleaner, matches buttons |
| **Buttons** | 4 gradients | 2 solid fills | Clear hierarchy |
| **Background** | Radial gradient | Solid cream | Simpler |
| **Countdown** | Gradient wash | Border accent | Functional, not decorative |
| **Typography** | System + DM Sans | Inter | Consistent, modern |
| **Copy** | Verbose | 50% shorter | Clearer, faster |
| **Status** | Footnote | Top badge | Visible upfront |
| **Welcome CTA** | "Demo journey" | "Live example" | Honest expectation |

---

**All changes preserve existing functionality while removing generic AI-generated feel.**
