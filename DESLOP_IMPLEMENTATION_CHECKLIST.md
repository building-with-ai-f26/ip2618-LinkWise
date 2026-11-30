# LinkWise Deslop — Implementation Checklist

**What Changes · What Stays · What to Test**

---

## FILES TO MODIFY

### 1. `docs/app/index.html` (CSS & HTML structure)
**Changes:**
- [ ] Load Inter font (`@import url('https://rsms.me/inter/inter.css')`)
- [ ] Replace all `font-family` declarations with `'Inter', -apple-system, ...`
- [ ] Remove logo gradient → `background: var(--brand)` (solid)
- [ ] Remove button gradients → `background: var(--brand)` (solid primary)
- [ ] Remove radial background gradient → `background: var(--bg)` (solid)
- [ ] Remove countdown state gradient washes → `border-left: 4px solid var(--comfy/soon/go)`
- [ ] Update CSS color vars (consolidate --bg-top/bot → --bg, remove --brand-2)
- [ ] Simplify button classes (`.btn-primary`, `.btn-secondary`, `.btn-pill`, `.btn-pill-ghost`)
- [ ] Update tagline: "Smarter connections, every day." → "Plan recurring trips, catch your next connection"

**Keep:**
- Operator colors (--hblr, --path)
- Status colors (--comfy, --soon, --go)
- Card border radius (22px)
- Countdown timer styles
- Journey map SVG styles
- Mobile viewport meta
- PostHog script

---

### 2. `docs/app/app.js` (UI copy & welcome screen)
**Changes:**
- [ ] Welcome heading: `<h1>Welcome to LinkWise</h1>` → `<h1>LinkWise</h1>`
- [ ] Welcome lead: "Your personal commuter assistant..." → "Save your commute. Never miss your next train."
- [ ] Welcome button: "Try a demo journey" → "Try a live example"
- [ ] Welcome button action: Open MTA LIVE directly (not Explore drawer)
- [ ] Welcome note: "LinkWise stores your commutes on this device (browser localStorage)..." → "Commutes stored on this device only."
- [ ] Empty countdown: "Create your first commute to see live departure countdowns." → "Create a commute to see the countdown"
- [ ] No selection: "Open <strong>My Commutes</strong> to pick a journey..." → "Select a commute to start"
- [ ] Storage error: "⚠ Could not save (check private browsing mode)" → "Save failed · Check storage settings"
- [ ] Countdown urgency: "PLENTY OF TIME" → "Comfortable", "GO NOW!" → "Go now"
- [ ] DEMO footnote: "ILLUSTRATIVE DEMO — simulated departure times..." → "Simulated data for demonstration"
- [ ] LIVE footnote: "LIVE data from the official MTA GTFS-Realtime feed..." → Remove (badge + freshness sufficient)
- [ ] Move data source badge to top of countdown card (before timer)
- [ ] Show feed freshness inline with LIVE badge

**Keep:**
- ScheduleService API
- Countdown timer logic
- Journey map generation
- Leg advancement ("I'm on this train")
- Transfer buffer logic
- PostHog capture events
- localStorage persistence
- Migration code

---

### 3. `docs/index.html` (Product Page)
**Changes:**
- [ ] Load Inter font (match app)
- [ ] Update hero tagline: "Smarter connections, every day. — a personalized..." → "LinkWise helps commuters plan recurring trips and catch their next transit connection."
- [ ] Update PRD §0 vision: Remove "personalized commuter assistant", replace with "LinkWise helps commuters plan recurring trips"
- [ ] Review Build Log entries: Flag unsupported "real-time" / "AI-powered" claims
- [ ] Update feature descriptions: Remove "large, colorful" decorative language
- [ ] Consolidate font-family to Inter
- [ ] Match color palette to app (single --bg, solid --brand)

**Keep:**
- Build Log historical accuracy
- Screenshots (can update later)
- PRD structure
- "DEMO" / "LIVE" / "SCHEDULED" distinctions
- Security.md references
- PostHog analytics setup

---

### 4. `AGENTS.md` (New rules)
**Add:**
- [ ] Typography rule: Inter font only, 400/700 weights, 5-step size scale
- [ ] Color rule: One brand color (electric violet #6D28D9), no gradients
- [ ] Copy rule: UI text <50 chars where possible, no chatbot language
- [ ] Data provenance rule: LIVE/SCHEDULED/DEMO/UNAVAILABLE badges required
- [ ] Privacy rule: No personal samples in public files (already exists, reinforce)
- [ ] Accessibility rule: Touch targets ≥44px, font-size ≥16px for body
- [ ] Automated checks: Bash scripts for gradient detection, long strings, chatbot speak

**Keep:**
- Existing rules (privacy, persistence, security, testing)
- Pre-deployment checklist
- Deployment workflow
- Secret protection

---

### 5. `tests/` (New automated checks — optional)
**Create:**
- [ ] `tests/deslop_checks.sh` — Bash script for gradient/font/copy checks
- [ ] `tests/ui_copy_length.test.js` — Flag UI strings >80 chars
- [ ] Add to pre-commit hook (optional)

**Keep:**
- All existing tests (270 schedule + 32 privacy + 30 persistence)
- Test coverage unchanged

---

## FILES THAT STAY UNCHANGED

### Core Logic
- ✅ `docs/app/app.js` — ScheduleService, planning algorithms, transfer logic (KEEP)
- ✅ `docs/app/data/demo_schedule.json` — Generic neutral data (KEEP)
- ✅ `docs/app/data/mock_schedule.json` — MTA LIVE service definition (KEEP)

### Privacy & Security
- ✅ `.gitignore` — Restricted GTFS files (KEEP)
- ✅ PostHog masking selectors (KEEP — verify after CSS changes)
- ✅ localStorage schema (KEEP)

### Testing
- ✅ `tests/schedule_logic.test.js` — All 177 tests (KEEP)
- ✅ `tests/privacy_regression.test.js` — All 32 tests (KEEP)
- ✅ `tests/persistence.test.js` — All 30 tests (KEEP)
- ✅ `tests/build_schedules.test.mjs` — All 31 tests (KEEP)

### Documentation
- ✅ `SECURITY.md` — Threat model (KEEP)
- ✅ `BUILD_4_PRIVACY_FIX_REPORT.md` — Historical record (KEEP)
- ✅ `DEPLOYMENT_REPORT.md` — Build 4 deployment log (KEEP)

---

## TESTING CHECKLIST (Post-Implementation)

### Automated Tests
- [ ] Run `node tests/persistence.test.js` — 30/30 passing
- [ ] Run `node tests/privacy_regression.test.js` — 32/32 passing
- [ ] Run `node tests/schedule_logic.test.js` — 177/177 passing
- [ ] Run `node tests/build_schedules.test.mjs` — 31/31 passing
- [ ] **Total: 270/270 passing (required)**

### Visual Regression
- [ ] Welcome screen: Inter font renders, solid logo, short copy
- [ ] Countdown card: Border accent (not gradient), status badge at top
- [ ] Buttons: Solid fills (not gradients), clear primary/secondary
- [ ] Background: Solid cream (not radial gradient)
- [ ] Operator colors: HBLR coral, PATH blue still visible
- [ ] Typography: Consistent Inter across all screens

### Functional Tests
- [ ] Welcome "Try a live example" → Opens MTA LIVE countdown directly
- [ ] MTA LIVE countdown shows "LIVE · MTA feed [X]s ago" badge at top
- [ ] DEMO countdown shows "DEMO · Simulated" badge at top
- [ ] Create commute → Save → Toast appears
- [ ] Countdown urgency: Border color changes (teal → amber → red)
- [ ] Journey map SVG renders correctly
- [ ] "I'm on this train → Next leg" advances correctly

### Mobile Tests
- [ ] Touch targets ≥44px (buttons, pills)
- [ ] Font size ≥16px for body text
- [ ] Welcome screen readable on 375px width
- [ ] Toast positioned correctly on small screens
- [ ] No horizontal scroll

### Privacy Verification
- [ ] PostHog masking still works (`.mask-pii`, `.cmx-name`, etc.)
- [ ] Session replay does not expose commute names
- [ ] No personal samples in demo_schedule.json
- [ ] Restricted GTFS files return 404 in production

### Copy Audit
- [ ] No "Smarter connections, every day" tagline
- [ ] No "personalized commuter assistant" language
- [ ] No "Welcome to LinkWise" heading
- [ ] No "Try a demo journey" button text
- [ ] No >100-char defensive footnotes
- [ ] All data source badges visible upfront

---

## DEPLOYMENT CHECKLIST (Same as Build 4)

### Pre-Deploy
- [ ] All 270 tests passing
- [ ] No secrets in staged files (`SECURITY.md` scan)
- [ ] No restricted GTFS files staged
- [ ] PostHog masking verified
- [ ] Manual mobile test (recommended)

### Deploy
- [ ] Commit to feature branch (`deslop-refinement`)
- [ ] Push to origin
- [ ] Merge to `main`
- [ ] Push `main` → GitHub Pages auto-deploys
- [ ] Verify production URL

### Post-Deploy
- [ ] Welcome screen shows new copy
- [ ] "Try a live example" opens MTA LIVE
- [ ] Countdown shows status badge at top
- [ ] No gradients visible
- [ ] Inter font loads correctly
- [ ] Product Page tagline updated

---

## BREAKING CHANGE RISKS

### Low Risk (Safe)
- ✅ Typography changes (Inter font)
- ✅ Color consolidation (remove gradients)
- ✅ Copy shortening (no logic changes)
- ✅ Logo simplification (visual only)
- ✅ Product Page updates (documentation only)

### Medium Risk (Test Carefully)
- ⚠️ Welcome button action (opens MTA LIVE directly, not Explore drawer)
- ⚠️ CSS class renames (`.btn` → `.btn-primary`, verify no broken selectors)
- ⚠️ Status badge repositioning (verify PostHog masking still works)

### High Risk (Do Not Touch)
- 🚫 ScheduleService API (no changes)
- 🚫 localStorage schema (no changes)
- 🚫 Countdown timer logic (no changes)
- 🚫 Journey planning algorithms (no changes)
- 🚫 PostHog capture events (no changes)

---

## ROLLBACK PLAN

**If deployment fails:**
1. Check console errors (font loading, CSS parse errors)
2. Verify tests still passing locally
3. If critical bug: `git revert [commit]` and redeploy
4. If visual issue only: Document and fix in follow-up

**Common issues:**
- Inter font fails to load → Check CDN availability, add local fallback
- CSS class rename breaks PostHog masking → Revert or update selectors
- Welcome button action fails → Check event listener attachment

---

## ESTIMATED TIME

### Phase 1: Typography & Color (1-2 hours)
- Load Inter font
- Remove all gradients
- Consolidate color palette
- Update logo/buttons/background

### Phase 2: Copy Reduction (2-3 hours)
- Update welcome screen
- Shorten all UI strings
- Reduce footnotes
- Update Product Page

### Phase 3: Welcome & Live CTA (2 hours)
- "Try a live example" button
- Direct MTA LIVE activation
- Test welcome flow

### Phase 4: Status Badges (2 hours)
- Move badges to top of countdown
- Inline freshness indicator
- Remove lengthy footnotes

### Phase 5: Product Page (1 hour)
- Update hero tagline
- Remove unsupported claims
- Match typography to app

### Phase 6: AGENTS.md Rules (1 hour)
- Add automated checks
- Document new guidelines
- Create bash scripts

**Total: 10-12 hours**

---

## SUCCESS CRITERIA

### Must Have (Required)
- ✅ All 270 automated tests passing
- ✅ No personal information in public files
- ✅ No gradients in UI
- ✅ Inter font loads on all screens
- ✅ Welcome "Try a live example" opens MTA LIVE
- ✅ Status badges visible at top of countdown
- ✅ UI copy <50 chars where possible
- ✅ PostHog masking still functional

### Should Have (Recommended)
- ✅ Manual mobile test passed
- ✅ No console errors in production
- ✅ Product Page tagline updated
- ✅ AGENTS.md rules documented

### Nice to Have (Optional)
- ✅ Automated deslop checks in CI
- ✅ Product Page screenshots updated
- ✅ Build Log summarized with new positioning

---

## SIGN-OFF

**Before Implementation:**
- [ ] User approves DESLOP_AUDIT.md recommendations
- [ ] User approves visual comparison (DESLOP_VISUAL_COMPARISON.md)
- [ ] User approves implementation phases

**After Implementation:**
- [ ] All tests passing (270/270)
- [ ] Manual verification complete
- [ ] User approves for deployment

**After Deployment:**
- [ ] Production URL verified
- [ ] Mobile testing complete (recommended)
- [ ] No breaking changes observed

---

**Next Step:** Await your approval to begin Phase 1 (Typography & Color) or propose adjustments.
