# LINKWISE — TUESDAY MVP: PHASE 1 FOUNDATION + GATE 1

**Branch:** `build5-connection-copilot` (unmerged, not deployed)
**Commit:** `048a2dd`
**Status:** Phase 1 complete. **GATE 1 — awaiting your approval before any Phase 2+ UI work.**

---

## GATE 1 — THE THREE REQUIRED DEMONSTRATIONS

All three computed using the **real, unmodified** `ScheduleService`/`commutePlan`/`calculateJourneyMetrics`/`journeyBreakdown` functions (no new engine), the **real, official PATH and NJ TRANSIT GTFS feeds** (freshly re-downloaded today, not assumed current), an injected Tuesday clock, and a **fictional, privacy-safe commute name** (no personal routine).

**Target date:** Tuesday, December 1, 2026 (the next Tuesday from today).

### 1. Morning itinerary — arrive by 9:00 AM

```
HBLR  Port Imperial → Hoboken     depart 8:08 AM  → arrive 8:20 AM   [SCHEDULED]
PATH  Hoboken → 33rd Street       depart 8:33 AM  → arrive 8:48 AM   [SCHEDULED]
Final arrival (incl. 5-min walk): 8:48 AM — 12 minutes before the 9:00 AM deadline
Total door-to-destination: 40 minutes
```

### 2. Evening itinerary — leave at/after 5:00 PM

```
PATH  33rd Street → Hoboken       depart 5:04 PM  → arrive 5:19 PM   [SCHEDULED]
HBLR  Hoboken → Port Imperial     depart 5:27 PM  → arrive 5:39 PM   [SCHEDULED]
Transfer buffer: 8 minutes (comfortable)
Final arrival: 5:39 PM — Total journey: 35 minutes
```

### 3. Missed-train recomputation (evening, missed the first leg)

```
"I missed my train" at 5:03 PM:
"Got it — your 5:04 PM PATH from 33rd Street. The next departure is at
5:12 PM (8 minutes later than planned). You'll still arrive at your
original time: 5:39 PM."
```
The 8-minute departure delay is fully absorbed by schedule slack on the connecting HBLR leg — a real, sane recomputation (0-minute arrival impact), using the leg-aware missed-train logic already fixed earlier in this branch's recovery work.

---

## A BLOCKER WAS FOUND AND FIXED WITHIN PHASE 1's OWN SCOPE

Phase 1 item 7 explicitly requires validating transfers chronologically. Building the evening itinerary with real data **immediately surfaced a genuine bug**: before any fix, the same evening scenario produced a transfer of **−18 minutes** — the HBLR "connection" departing at 5:01 PM, fourteen minutes *before* the PATH train it was supposedly connecting from even arrived (5:19 PM).

**Root cause:** `calculateJourneyMetrics()`'s not-yet-boarded path anchored the second leg's departure search on the **device clock**, not on the first leg's actual scheduled arrival (that clock-anchoring is intentional and correct for the live countdown's own display, but wrong for a full-journey preview).

**Fix (minimal, confined to the one function):** leg 2's departure is now found via the same transfer-aware, buffer-respecting `onwardDepartures()` lookup already used once the rider has boarded, anchored on leg 1's real scheduled arrival. Falls back to the prior behavior only for MOCK legs (which have no scheduled arrival to anchor on). I treated this as in-scope because it's literally Phase 1 task #7, not a UI change, and GATE 1 could not otherwise be honestly demonstrated for the evening journey. Full detail, reproduction, and before/after evidence in commit `048a2dd`.

**Regression:** 595/595 tests passing (592 prior + 3 new, including a permanent guard using the always-committed `demo_schedule.json` so this protection runs in any environment, not just machines with the optional real GTFS data).

---

## 1. TIMETABLE AVAILABILITY & PERMISSION ASSESSMENT

| Source | Status | Effective window | Covers Tuesday Dec 1 2026? |
|---|---|---|---|
| **PATH** official GTFS (`PATH_GTFS.zip`, machine-readable, re-downloaded today) | ✅ Live, valid | 2026-11-19 → 2027-01-01 | ✅ Yes |
| **HBLR** official NJ TRANSIT rail GTFS (`rail_data.zip`, re-downloaded today) | ✅ Live, valid | 2026-11-26 → 2027-05-24 | ✅ Yes |
| HBLR PDF you provided (`hblr.pdf`) | ✅ Reachable (200, real PDF), confirms HBLR is a genuine NJ TRANSIT weekday timetable covering Port Imperial/Hoboken/9th Street | ⚠️ No machine-extractable effective date anywhere in the PDF text (checked for "effective"/"valid"/year mentions — none found); metadata shows June 2026 creation. **Not used as a data source** — see below. |
| PATH schedules-maps page you provided | ✅ Reachable (200) | N/A — this is a client-rendered React shell with `<div id="page"></div>` and no static schedule content (same finding as the earlier PATH real-time investigation this session). **Cannot be parsed for data.** |

**Decision:** continue using the **already-integrated, machine-readable GTFS feeds** (the same ones `tools/build_schedules.mjs` already fetches) as the authoritative SCHEDULED source, rather than attempting to parse the dense, header-less HBLR PDF or the JS-rendered PATH page. The GTFS feeds carry explicit, machine-checkable `serviceStart`/`serviceEnd` dates (already enforced by the existing `scheduledState()` UNAVAILABLE check) — a stronger currency guarantee than either document you linked provides on its own. I re-ran `tools/build_schedules.mjs` today rather than trusting the 8-day-old local copy, per "do not assume... remains current."

**Reuse/redistribution permission — unchanged, still unresolved, this is the real blocker for anything beyond local development:**
- NJ TRANSIT (HBLR): requires a registered developer account to redistribute. Not yet confirmed.
- PATH/PANYNJ: redistribution permission not yet confirmed.
- This is the **same, pre-existing constraint already documented in AGENTS.md and `.gitignore`** — not new. `path_schedule.json`/`hblr_schedule.json` remain git-ignored and were not committed in today's work (confirmed via `git status`).

**What this means concretely:** everything demonstrated above for GATE 1 is valid and correct **for local development and your own review**, exactly like the existing local SCHEDULED workflow already documented in AGENTS.md. It does **not** change whether real PATH/HBLR data may be committed or deployed publicly — that remains blocked pending the same approvals already on file. If you want the *deployed* Tuesday MVP to show real SCHEDULED times (not DEMO), that redistribution approval needs to be resolved first; I am not treating this message as having granted it, since it wasn't explicitly addressed. **Please confirm explicitly if/when those approvals are secured**, or confirm you're comfortable with the deployed product continuing to show the Tuesday workflow on the existing synthetic DEMO dataset (as today) while real SCHEDULED data remains a local-only, authorized-developer-machine experience.

---

## 2. EXISTING CODE TO PRESERVE (CONFIRMED WORKING, REUSED AS-IS)

- `ScheduleService` (`app.js`) — single data seam; unchanged.
- `commutePlan()` — arrive-by/fixed/next-available scheduling; unchanged except the one `calculateJourneyMetrics` fix above.
- `journeyBreakdown()`/`planArriveBy()` — backward-chaining arrive-by planner; already chronologically correct, unchanged.
- `calculateJourneyMetrics()` — now fixed for chronological validity; same signature, same return shape, all existing callers (dashboard + every copilot handler) unaffected.
- `suggestCommuteId()` — commute selection; unchanged, already shared correctly between dashboard and copilot per the prior recovery work.
- `legStatus()` — DEMO/MOCK/SCHEDULED/LIVE labeling; unchanged.
- The entire `connection_copilot.js` intent-parsing and leg-resolution engine (explicit-text-match, boarding-progress, proximity fallback, leg-index-aware missed-train recompute) — all fixed and verified earlier this session; reused, not rebuilt.
- `tools/build_schedules.mjs` — already correctly fetches the official GTFS feeds and writes git-ignored output; unchanged.
- Privacy fixes, persistence (`loadCommutes`/`saveCommutes`/migration), localStorage schema — untouched by anything in this message.

---

## 3. PROPOSED DATA ARCHITECTURE (FOR PHASE 1 COMPLETION, NO UI YET)

- **One shared itinerary representation:** the existing `calculateJourneyMetrics()` return object (now chronologically correct) already serves this purpose — dashboard and copilot both already consume it identically (verified in the prior recovery's acceptance tests). No new representation needed; Phase 1 item 5 ("establish one validated itinerary representation shared by dashboard and copilot") is **already satisfied** by the existing architecture plus today's fix.
- **One "Tuesday MVP" saved-commute pair** (morning + evening) will be the product's featured recommendation, built with real SCHEDULED service IDs when available locally, falling back to the existing DEMO dataset on the public deployment (same established pattern as the current Monday DEMO flagship) until redistribution permission is resolved.
- No new backend, no new API, no new journey-calculation engine — confirmed feasible and already demonstrated above.

---

## 4. UI IMPLEMENTATION SEQUENCE (PHASES 2–6, NOT STARTED)

Per your own staging instructions, proposed order once Phase 1 is approved:

1. **Visual tokens + navigation shell** — new CSS variables (`#57068C`/`#8900E1`, white cards, thin borders, no gradients), update AGENTS.md rule 11 alongside the CSS in the same stage, add the three-tab bottom nav + purple header shell without yet populating tab content.
2. **Today screen** — build against the now-corrected `calculateJourneyMetrics()`, keeping the existing countdown/leg-advance functionality present but visually secondary, per your explicit instruction.
3. **Commutes screen + setup** — replace the drawer, preserving the exact existing localStorage schema (additive UI only, no schema migration needed beyond what the existing privacy migration already does).
4. **Ask screen + integration** — full-screen replacement of the floating panel, reusing `generateResponse()`/`parseIntent()` unchanged; add the two explicitly new questions ("How do I get home?", "Is my train on time?") as new intents following the same pattern as `next_commute` was added earlier this session.
5. **Legacy UI cleanup** — only after 1–4 are verified, remove the floating chat panel and old drawer code, consolidate styles, remove the old gradient/cream rules.

Each stage: full regression suite + new integration tests + AGENTS.md §3a checks + explicit manual-browser-testing steps reported, per your instructions. No stage will touch persistence or journey-calculation code without calling it out separately, as happened with today's Phase 1 fix.

---

## 5. RISKS AND BLOCKERS

1. **Redistribution permission (see §1)** — the central unresolved blocker for *deploying* real SCHEDULED data publicly. Does not block local development or this GATE 1 demonstration.
2. **"Is my train on time?" (Phase 5)** requires being very precise in wording: the app has no live PATH/HBLR real-time feed (confirmed and deliberately not reopened, per your instruction). The honest answer is always some form of "only the published SCHEDULED timetable is available; I can't confirm real-time on-time status for PATH/HBLR" — this must never be phrased in a way that implies live tracking exists.
3. **"How do I get home?"** needs a clear, deterministic mapping from "the current/morning commute" to "its paired return commute" — this requires either an explicit user-configured pairing (Commutes tab) or a heuristic (e.g., same two stations, reversed). Needs a product decision in Phase 4 design, not just a Phase 5 chat fix.
4. **Browser-only behaviors** (visual rendering, tap targets, responsive breakpoints, PostHog input masking on the new Ask screen) cannot be verified by any Node-level test, per your own instruction — every UI stage will need explicit manual browser verification before being considered done, exactly as flagged throughout this session's prior work.
5. **Mobile-first responsive verification** has no automated tooling in this environment (no browser automation installed, consistent with earlier findings); will rely on manual testing with reported exact steps.

---

## 6. ACCEPTANCE CRITERIA (FOR THE EVENTUAL FULL TUESDAY MVP)

1. Morning and evening Tuesday itineraries both compute from real, currently-valid SCHEDULED or clearly-labeled DEMO data — never invented MOCK times for the featured Tuesday flagship.
2. Dashboard (Today tab) and copilot (Ask tab) report identical numbers for the same itinerary at the same moment — already structurally guaranteed by the shared `calculateJourneyMetrics()`/`suggestCommuteId()` functions, to be re-verified visually once the Today/Ask tabs exist.
3. A missed-train question on either leg recomputes the correct downstream connection and final arrival, with departure delay and arrival delay always shown independently.
4. "Is my train on time?" never implies real-time tracking that doesn't exist.
5. Commutes tab preserves 100% of existing saved commutes and their fields; no destructive schema change.
6. No gradient gets reintroduced; brand tokens match `#57068C`/`#8900E1` exactly per your spec.
7. Full automated regression suite stays green at every stage; every UI-affecting stage additionally gets explicit manual browser verification before being called done.

---

## DELIVERY CONFIRMATION FOR THIS MESSAGE

- ✅ Phase 1 data/itinerary foundation work completed and demonstrated (GATE 1).
- ✅ One real, confirmed foundational bug found and fixed, within Phase 1's own explicit scope (chronological transfer validation).
- ✅ Full regression suite: 595/595 passing.
- ❌ No UI, CSS, AGENTS.md, or navigation code touched — Phase 2+ not started.
- ❌ No real schedule data committed or deployed — remains git-ignored, local-only, exactly as already established.
- ❌ No merge, no deploy.

**Awaiting your approval of this Phase 1 foundation (and a decision on the redistribution-permission question in §1) before starting Phase 2.**
