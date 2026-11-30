# BUILD 5 — PATH REAL-TIME DATA: FEASIBILITY INVESTIGATION

**Investigation Date:** November 30, 2026  
**Status:** 🔍 INVESTIGATION ONLY — NO CODE CHANGES, NO IMPLEMENTATION  
**Branch:** build5-connection-copilot (no commits from this investigation)

All tests below were run live against the real internet endpoints using `curl` and a Node.js protobuf decoder. No credentials, mobile-app tokens, or access-restriction bypasses were used.

---

## EXECUTIVE SUMMARY

| Source | Status Today | Verdict |
|---|---|---|
| Matt Razza's `path.api.razza.dev` | ❌ **DOWN** (connection times out) | Do not use |
| `path.transitdata.nyc/gtfsrt` (GTFS-RT feed) | ✅ **UP**, fresh, updates every 15s | Technically usable, but IDs are undocumented/unstable and unmapped to official GTFS |
| PANYNJ internal JSON (`panynj.gov/bin/portauthority/ridepath.json`) | ✅ **UP**, fresh, updates every 15s, human-readable | Best available data quality, but **undocumented/unofficial endpoint** |
| Official PATH static GTFS (`PATH_GTFS.zip`) | ✅ **UP** (already used by `tools/build_schedules.mjs`) | Already integrated for SCHEDULED mode; not real-time |

**Bottom line:** A technically working real-time PATH data path exists today, but it depends entirely on an **undocumented internal API** with no public terms of service, no developer agreement, and already one broken predecessor (Razza's archived API) in its dependency chain. **Recommendation: do not integrate yet.** See "Recommendation" section at the end.

---

## 1. ENDPOINT-BY-ENDPOINT TEST RESULTS

### 1a. Matt Razza's path-data API — ❌ DEAD

```
curl -v --max-time 15 https://path.api.razza.dev/v1/stations/hoboken/realtime
→ DNS resolves (159.89.241.135), TCP connection times out after 15s
→ No response, HTTP_STATUS: 000
```

Confirmed via GitHub API:
```json
{ "archived": true, "pushed_at": "2024-02-21T23:08:50Z" }
```

**Conclusion:** The repo was archived and the hosted server is no longer running. This matches the limitation you flagged. **Cannot be used.**

### 1b. `path.transitdata.nyc/gtfsrt` (jamespfennell's converter) — ✅ LIVE

```
curl -I https://path.transitdata.nyc/gtfsrt
→ HTTP/2 200, content-type: application/octet-stream, size: 5423 bytes
```

Decoded the GTFS-Realtime `FeedMessage` protobuf using the project's **existing** dependency-free decoder (`_pbVarint` / `_pbFields` in `docs/app/app.js`, already used for the MTA feed) — no new library needed.

**Feed header:**
```
Feed version: 0.2
Feed timestamp: 2026-11-30T19:34:25Z  (age: 42–72s across 3 samples, 15s apart)
```

**3 consecutive samples 20s apart** showed the timestamp advancing by exactly 15s each time — confirms genuinely live, non-frozen data.

**Important discovery — checked the feed's own status page** (`https://path.transitdata.nyc/`):
```html
Data source API: Panynj API
Update period: 15s
```
This tells us the **currently deployed instance** is NOT using Razza's (dead) API as its backend — the maintainer already switched it to pull from the **PANYNJ JSON API** (see 1c) and re-emit it as GTFS-Realtime. So this feed is really just a protobuf wrapper around the same underlying data as 1c.

**Critical compatibility problem found:** The README claims *"the stop IDs and route IDs match up [with] the official GTFS Static data."* We tested this directly and it is **false for the currently running deployment**:

| | GTFS-RT feed | Official static GTFS (`PATH_GTFS.zip`) |
|---|---|---|
| Route IDs seen | `859`, `860`, `861`, `862` | `ATW`, `BLU`, `GRE`, `RED`, `YEL` |
| Stop IDs seen | `26722`–`26734` | `781718`–`781750`, `place_HOB`, etc. |

**Zero overlap.** The numeric route/stop IDs are internal PANYNJ codes with no published lookup table. We cannot reliably map `26733` → "Hoboken" or `862` → "BLU line" without guessing. The GTFS-RT wrapper also collapses all real arrivals into fake single-stop "trips" with random IDs (per the README) — there is no trip-linkage, so you cannot even track one train across stops.

**Conclusion:** Live and fresh, but **effectively a dead end for extracting station names or line identity** without undocumented reverse-engineering.

### 1c. PANYNJ internal JSON API (`ridepath.json`) — ✅ LIVE, BEST DATA QUALITY

```
curl https://www.panynj.gov/bin/portauthority/ridepath.json
→ HTTP/2 200, content-type: application/json, 9939 bytes
→ cache-control: max-age=15, public   (same 15s cadence)
```

This is the actual data source that powers the **live PATH train countdown widget embedded on panynj.gov's own PATH schedules page**, and is what `jamespfennell`'s GTFS-RT converter is now proxying.

**Confirmed response structure (real field names observed):**
```json
{
  "results": [
    {
      "consideredStation": "HOB",
      "destinations": [
        {
          "label": "ToNY",
          "messages": [
            {
              "target": "WTC",
              "secondsToArrival": "68",
              "arrivalTimeMessage": "1 min",
              "lineColor": "65C100",
              "headSign": "World Trade Center",
              "lastUpdated": "2026-11-30T14:32:52.191226-05:00"
            },
            {
              "target": "33S",
              "secondsToArrival": "548",
              "arrivalTimeMessage": "9 min",
              "lineColor": "4D92FB",
              "headSign": "33rd Street",
              "lastUpdated": "2026-11-30T14:32:52.191226-05:00"
            }
          ]
        }
      ]
    }
  ]
}
```

**Fields confirmed present:**
| Field | Present? | Notes |
|---|---|---|
| Station | ✅ `consideredStation` | 3-letter codes: HOB, WTC, NWK, JSQ, GRV, NEW, HAR, CHR, 09S, 14S, 23S, 33S, EXP |
| Route/Line | ⚠️ Partial | No route ID, but `lineColor` matches official hex codes exactly (verified below) |
| Direction/headsign | ✅ `headSign` + `target` + `label` (`ToNY`/`ToNJ`) | Clear and human-readable |
| Predicted arrival | ✅ `secondsToArrival` + `arrivalTimeMessage` | Both a precise number and a rounded display string |
| Data timestamp | ✅ `lastUpdated` | Per-message ISO 8601 timestamp with timezone offset |
| Service status | ❌ **NOT present** | No alerts, delays, or service-disruption flags anywhere in the payload |
| Platform/track | ❌ **NOT present** | Confirmed absent from every field in every station's response |

**13 stations covered** (all of PATH): NWK, HAR, JSQ, GRV, NEW, EXP, HOB, WTC, CHR, 09S, 14S, 23S, 33S.

**Verified Hoboken → 33rd Street direction, with cross-check against official data:**
```
HOB → target=33S, headSign="33rd Street", lineColor=4D92FB
```
Checked against the official static `routes.txt`:
```
BLU,BLU,"Hoboken - 33rd Street",...,4D92FB,...
```
**Exact color match confirms this is genuinely the BLU (Hoboken–33rd Street) line, correctly labeled.** We cross-checked all color/headsign combinations seen across all 13 stations against the 5 official route colors (`ATW`/`YEL`=FF9900, `BLU`=4D92FB, `GRE`=65C100, `RED`=D93A30) — **every single one matched**, with zero unexplained colors. This is strong (though not 100% certain) evidence the data is authentic and correctly attributed.

**Freshness verification:** `lastUpdated` timestamp was 79 seconds old at time of check — consistent with the ~15s update cadence plus Cloudflare/CDN caching (`cache-control: max-age=15`).

**Conclusion:** This is clearly the highest-quality, most directly usable real-time PATH source found. It is also the one your prompt specifically flagged as "the alternative Port Authority schedule-site JSON source" — confirmed to exist and work.

### 1d. Official static PATH GTFS (already in use) — ✅ confirmed still working

```
curl https://www.panynj.gov/content/dam/path/gtfs/PATH_GTFS.zip
→ HTTP 200, 262,257 bytes, valid ZIP
```

This is the exact URL already hardcoded in `tools/build_schedules.mjs` (line 316) for the existing SCHEDULED-mode build pipeline. No changes needed here — already working, already git-ignored per AGENTS.md pending redistribution approval.

---

## 2. CORS / BROWSER ACCESS TEST (Critical for GitHub Pages)

Both the GTFS-RT feed and the PANYNJ JSON API were tested with a simulated cross-origin request matching the real Pages origin:

```
curl -H "Origin: https://building-with-ai-f26.github.io" \
     -X OPTIONS -H "Access-Control-Request-Method: GET" \
     https://www.panynj.gov/bin/portauthority/ridepath.json
→ HTTP 403 (preflight rejected)

curl -H "Origin: https://building-with-ai-f26.github.io" \
     https://www.panynj.gov/bin/portauthority/ridepath.json
→ HTTP 200, but NO Access-Control-Allow-Origin header anywhere in the response
```

Same result for `path.transitdata.nyc/gtfsrt` — 200 OK to curl, but **no CORS header present**.

**Conclusion: Neither source can be called directly from the browser on GitHub Pages.** `curl` ignores CORS (it's a browser-only security mechanism), which is why these succeed from the command line but **would fail silently or with a console CORS error in any real user's browser**. A static site cannot work around this — **a server-side proxy is mandatory** for either source, confirming your suspicion in point 8 of the brief.

---

## 3. LEGAL / TERMS / RELIABILITY ASSESSMENT

| Factor | Official static GTFS | PANYNJ `ridepath.json` | GTFS-RT wrapper feed |
|---|---|---|---|
| Publicly documented as an API? | Partially (old dev page now 404; file itself still hosted) | **No** — it's an internal endpoint powering a website widget | No — it's a 3rd-party volunteer's re-wrapping of the above |
| Terms of use / rate limits published? | None found | None found | None found; maintainer's own README says "be nice" re: polling frequency |
| robots.txt restriction? | Not disallowed | Not disallowed (path not listed either way) | N/A (3rd-party domain) |
| Officially sanctioned for 3rd-party reuse? | Ambiguous — same open question already flagged in AGENTS.md ("PATH/PANYNJ redistribution permission is NOT yet confirmed") | **No** — this is the backend for PANYNJ's own website widget, not a published developer resource | No — explicitly a hobby project built by reverse-engineering the above |
| Dependency risk | Low (official, long-lived file) | Medium — could change/break without notice, no SLA | **High** — already has one broken upstream dependency (Razza) in its history; maintained by one individual (`pushed_at: 2024-05-27`, over 2 years with no commits) |
| Attribution required? | PATH/PANYNJ (per existing AGENTS.md note) | PATH/PANYNJ (unofficial use) | PATH/PANYNJ + jamespfennell (MIT) |

**Key legal point:** AGENTS.md already establishes that **PATH/PANYNJ redistribution permission is unconfirmed** for the *static* schedule data LinkWise already fetches locally (and deliberately keeps git-ignored/undeployed). The real-time JSON source raises the **same unresolved permission question**, but with less legitimacy — it is not even a published "developer" resource, just the JSON backing a page widget. Using it in a publicly deployed product without PANYNJ's explicit consent carries the same category of risk already flagged for PATH static data, arguably higher since there's no public documentation suggesting third-party reuse was ever intended.

---

## 4. CAN PREDICTED ARRIVALS BE SAFELY COMBINED WITH SCHEDULE DATA?

**Technically:** Partially.

- The PANYNJ JSON source identifies station + direction + headsign + ETA clearly enough to compute "next train from Hoboken toward 33rd Street arrives in 9 minutes" **today**, independent of the static schedule.
- It does **not** provide a `trip_id`, so it **cannot** be joined to the static GTFS `stop_times.txt` to know "this specific prediction corresponds to the scheduled 8:17 AM departure." You can only say "a BLU-line train toward 33rd St is coming in 9 minutes" — not "your usual 8:17 AM train is running 3 minutes late."
- The GTFS-RT wrapper has the same limitation, explicitly documented by its own author: *"There is no trip data... no easy way to connect arrival times for the same train at multiple stops."*

**Conclusion:** You could answer "when is the next PATH train toward 33rd Street from Hoboken, right now" accurately — but you could **not** compute true schedule-adherence ("is my specific planned train running late?") or reliable transfer feasibility tied to a *specific* trip. Transfer-feasibility math in the existing `commutePlan()` logic assumes a matched scheduled trip; this data doesn't support that linkage.

---

## 5. WHAT LINKWISE COULD ACCURATELY ANSWER (IF APPROVED)

✅ "What's the next PATH train from Hoboken toward 33rd Street right now?" (ETA-based, not schedule-tied)  
✅ "Is a train toward WTC/33rd Street coming soon from this station?" (any of the 13 PATH stations)  
✅ Correct line identity (BLU/GRE/RED/YEL) via verified color-matching  
✅ Data freshness (can honestly show "updated Xs ago")

## 6. WHAT REMAINS UNAVAILABLE

❌ Platform/track assignment (confirmed absent from every source tested)  
❌ Service alerts / delay reasons / disruption status  
❌ Linking a live arrival to a *specific* scheduled trip (no trip_id in real-time data)  
❌ True "is my 8:17 AM train delayed" schedule-adherence tracking  
❌ Any guarantee of uptime/SLA — this is reverse-engineered access to an internal endpoint, not a supported API  

---

## 7. RECOMMENDED ARCHITECTURE (IF YOU APPROVE PROCEEDING)

GitHub Pages cannot call either source directly (no CORS). The only safe architecture is:

```
Browser (GitHub Pages, static)
   → calls a small serverless proxy you control (e.g. Cloudflare Worker / Vercel function)
       → proxy fetches https://www.panynj.gov/bin/portauthority/ridepath.json server-side
       → proxy strips to just the fields LinkWise needs, adds its own fetch timestamp
       → proxy returns JSON with permissive CORS headers
   → app labels result LIVE only if proxy's fetch timestamp is < ~30s old; otherwise UNAVAILABLE
```

This would be a **new backend dependency** (a proxy function/service) — which AGENTS.md section 5 requires **explicit human approval** for ("Adding a dependency, backend, database, authentication, or any paid/credentialed API"). Even a free-tier serverless function is a backend addition.

**This has NOT been implemented.** No proxy, no new code, no deploy.

---

## 8. RECOMMENDATION

**Do not integrate at this time.** Reasoning:

1. **Legal ambiguity is the blocking issue, not technical feasibility.** The data technically works, but it's an undocumented internal endpoint with no public terms, sitting in the exact same "redistribution permission unconfirmed" category AGENTS.md already flags for PATH static data — except with even less evidence of intended third-party use.
2. **Fragility:** The entire chain already has one dead link (Razza's API). The PANYNJ JSON endpoint could change paths or shape without notice, with zero SLA.
3. **Requires a new backend** (proxy), which is an "ask me first" item per AGENTS.md §5 regardless of the data-source question.
4. **Limited incremental value given the gaps:** no platform info, no service alerts, no trip-linkage to scheduled departures — so it cannot deliver true "is my train late" functionality, only a generic "next train in X minutes" display, similar in spirit to what the existing MTA LIVE demo already showcases architecturally.

**If you want to proceed anyway**, the next approval-gated steps would be: (a) make a good-faith attempt to confirm PANYNJ's position on third-party reuse of `ridepath.json` (e.g., contacting PATH press/developer relations), (b) approve adding a minimal serverless proxy as a new backend dependency, and (c) scope the UI to an honest "approximate ETA, not platform- or trip-specific" LIVE label distinct from the existing MTA LIVE demo.

**No implementation, merge, or deploy has occurred.** This report is investigation-only, per your instructions.
