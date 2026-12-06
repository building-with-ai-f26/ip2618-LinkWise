// LinkWise — Smarter connections, every day.
//
// A personalized commuter assistant for NJ <-> NYC riders. The centerpiece is a
// large, colorful departure countdown that updates every second and rolls to
// the next eligible departure when one passes.
//
// ILLUSTRATIVE MOCK DATA ONLY. Departure times come from app/data/mock_schedule.json
// and are hand-entered recurring EXAMPLES — not live or verified PATH /
// NJ Transit / Hudson-Bergen Light Rail schedules. Nothing here is real-time.
//
// Architecture (future-API friendly):
//   mock_schedule.json  ->  ScheduleService (the single data seam)  ->  UI
// Swapping in a real transit API later means reimplementing ScheduleService
// only; the dashboard, countdown, and onboarding code stay the same.

const COMMUTES_KEY = 'linkwise_commutes_v1';
const SEEDED_KEY = 'linkwise_seeded_samples_v1';   // ids of sample commutes ever seeded (prevents duplicate accumulation)
const MIGRATION_KEY = 'linkwise_migrated_v2';       // one-time privacy migration flag
const PERSONAL_SAMPLE_IDS = ['morning_to_nyu', 'evening_home']; // removed in Build 4

// A "recommended" (comfortable) transfer threshold for DISPLAY ONLY. The planner
// still uses MIN_TRANSFER_BUFFER_MIN (4) as the feasibility floor; this larger
// value only drives a "tight connection" warning in the UI. Not a default change.
const RECOMMENDED_COMFORT_MIN = 7;

let SCHEDULE = null;          // raw mock schedule document
let commutes = [];            // user commutes (persisted)
let activeCommuteId = null;   // currently shown commute
let activeLegIndex = 0;       // which leg of the active commute is in focus
let legBoarded = [];          // per-leg boarded train {when, arr} captured as the rider advances
let tickHandle = null;        // setInterval handle for the 1s countdown
let activeTab = 'today';      // Build 5 Phase 2: 'today' | 'commutes' | 'ask' -- navigation shell only

// ---- Robust helpers: never fail silently -----------------------------------

function el(id) {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing page element #${id} (HTML/JS out of sync — try a hard refresh).`);
  return node;
}

function showFatalError(err) {
  console.error('[LinkWise] load failed:', err);
  let banner = document.getElementById('fatal-error');
  if (!banner) {
    banner = document.createElement('div');
    banner.id = 'fatal-error';
    banner.style.cssText =
      'margin:0 auto 20px;max-width:560px;background:#7f1d1d;color:#fff;border:1px solid #ef4444;' +
      'border-radius:12px;padding:14px 16px;font:14px -apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;';
    const wrap = document.querySelector('.wrap') || document.body;
    wrap.insertBefore(banner, wrap.firstChild);
  }
  banner.innerHTML = '<strong role="alert">LinkWise couldn’t load its trip data.</strong><br>' +
    '<button type="button" class="btn">Reload LinkWise</button>';
  banner.querySelector?.('button')?.addEventListener('click', () => window.location.reload());
  const dashboard = document.getElementById('dashboard');
  if (dashboard) dashboard.textContent = '';
}

const esc = s => String(s).replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---- Toast notifications (save feedback, warnings) ------------------------

function showToast(message, type = 'info') {
  let toast = document.getElementById('toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'toast';
    document.body.appendChild(toast);
  }
  toast.className = `toast toast-${type}`;
  toast.textContent = message;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 3000);
}

function checkStorageAvailable() {
  try {
    const test = '__storage_test__';
    localStorage.setItem(test, test);
    localStorage.removeItem(test);
    return true;
  } catch {
    return false;
  }
}

// ===========================================================================
//  ScheduleService — the ONLY place that knows about the data source.
//  Replace the internals here to connect a real PATH / NJT / HBLR API later.
// ===========================================================================

function feedTimestampIsFresh(feedTs, maxAge = 120) {
  return Number.isFinite(feedTs) && Math.abs(Date.now() / 1000 - feedTs) <= maxAge;
}

const ScheduleService = {
  doc: null,
  _scheduledDocs: [],            // additional SCHEDULED documents (PATH / HBLR)
  _schedMetaByService: {},       // serviceId -> owning scheduled doc's _meta
  
  // Backward compatibility: map legacy service IDs to current IDs (for pre-existing saved commutes)
  _legacyIdMap: {
    'hblr_port_imperial_to_hoboken': 'hblr_port_imperial_to_hblr_hoboken',
    'hblr_hoboken_to_port_imperial': 'hblr_hoboken_to_hblr_port_imperial',
    'path_hoboken_to_33rd': 'path_hoboken_to_path_33rd'
  },
  
  // Resolve a service ID, checking legacy aliases first
  _resolveServiceId(id) {
    return this._legacyIdMap[id] || id;
  },
  
  init(doc) { this.doc = doc; this._scheduledDocs = []; this._schedMetaByService = {}; },

  // Merge a preprocessed SCHEDULED/DEMO document into the live service catalog.
  // Operators/stations/services are added (deduped by id). If a service with the
  // same ID already exists (e.g. a MOCK placeholder), and the new service is DEMO
  // or SCHEDULED, it replaces the placeholder ("upgrading" it). Safe if file is absent.
  addScheduledDoc(sdoc) {
    if (!sdoc || !Array.isArray(sdoc.services)) return;
    this._scheduledDocs.push(sdoc);
    const meta = sdoc._meta || {};
    for (const op of (sdoc.operators || [])) if (!this.doc.operators.some(o => o.id === op.id)) this.doc.operators.push(op);
    for (const st of (sdoc.stations || [])) if (!this.doc.stations.some(s => s.id === st.id)) this.doc.stations.push(st);
    for (const sv of sdoc.services) {
      const existingIdx = this.doc.services.findIndex(s => s.id === sv.id);
      if (existingIdx >= 0 && (sv.dataBasis === 'demo' || sv.dataBasis === 'scheduled')) {
        // Replace existing MOCK placeholder with DEMO/SCHEDULED service
        this.doc.services[existingIdx] = sv;
      } else if (existingIdx < 0) {
        // Add new service
        this.doc.services.push(sv);
      }
      // Track metadata for all DEMO/SCHEDULED services
      this._schedMetaByService[sv.id] = meta;
    }
  },

  operator(id) { return this.doc.operators.find(o => o.id === id) || null; },
  station(id) { return this.doc.stations.find(s => s.id === id) || null; },
  service(id) { 
    const resolvedId = this._resolveServiceId(id);
    return this.doc.services.find(s => s.id === resolvedId) || null; 
  },
  get services() { return this.doc.services; },
  get sampleCommutes() {
    let out = (this.doc.sampleCommutes || []).slice();
    for (const sd of this._scheduledDocs) if (Array.isArray(sd.sampleCommutes)) out = out.concat(sd.sampleCommutes);
    return out;
  },

  // Is this service powered by a real-time API (not mock)?
  isLive(serviceId) { const s = this.service(serviceId); return !!(s && s.live); },

  // Is this service backed by a published timetable (SCHEDULED, not live, not mock)?
  isScheduled(serviceId) { const s = this.service(serviceId); return !!(s && s.dataBasis === 'scheduled'); },
  // Is this a clearly-labeled synthetic DEMO service (illustrative, never real)?
  isDemo(serviceId) { const s = this.service(serviceId); return !!(s && s.dataBasis === 'demo'); },
  // "Planned" = timetable-shaped (trips + calendars): SCHEDULED or DEMO. Both are
  // planned/transfer-checked the same way; only their LABEL differs. (Never LIVE/MOCK.)
  isPlanned(serviceId) { const s = this.service(serviceId); return !!(s && (s.dataBasis === 'scheduled' || s.dataBasis === 'demo')); },
  scheduledMeta(serviceId) { return this._schedMetaByService[serviceId] || null; },

  // SCHEDULED availability: a published timetable can go stale. Returns
  //   { status: 'scheduled' } when usable, or
  //   { status: 'unavailable', reason } when expired / not-yet-effective / empty.
  // This is what powers the honest UNAVAILABLE state (we never show expired times
  // as if current).
  scheduledState(serviceId, now = new Date()) {
    const svc = this.service(serviceId);
    if (!svc || !(svc.dataBasis === 'scheduled' || svc.dataBasis === 'demo')) return { status: 'n/a' };
    const meta = this.scheduledMeta(serviceId) || {};
    const today = ymd(now);
    if (meta.serviceEnd && today > meta.serviceEnd) return { status: 'unavailable', reason: 'published schedule has expired' };
    if (meta.serviceStart && today < meta.serviceStart) return { status: 'unavailable', reason: 'schedule not yet in effect' };
    if (!Array.isArray(svc.trips) || !svc.trips.length) return { status: 'unavailable', reason: 'no scheduled trips for this leg' };
    return { status: 'scheduled' };
  },

  // Live cache keyed by serviceId:
  //   { status: 'loading'|'live'|'unavailable', reason, departures:[{when,route,epoch}], feedTs, fetchedAt }
  _liveCache: {},
  liveState(serviceId) {
    const state = this._liveCache[serviceId] || { status: 'loading' };
    if (state.status === 'live' && !feedTimestampIsFresh(state.feedTs, this.service(serviceId)?.maxFeedAgeSeconds)) {
      return { ...state, status: 'unavailable', reason: 'live feed timestamp unavailable or stale', departures: [] };
    }
    return state;
  },

  // Fetch + parse the real MTA feed for a live service, updating the cache.
  // Never throws: any failure sets status 'unavailable' with a reason.
  async refreshLive(serviceId) {
    const svc = this.service(serviceId);
    if (!svc || !svc.live) return;
    const set = (o) => { this._liveCache[serviceId] = Object.assign({ fetchedAt: Date.now() }, o); };
    let buf;
    try {
      const res = await fetch(svc.feedUrl, { cache: 'no-store' });
      if (!res.ok) return set({ status: 'unavailable', reason: `feed HTTP ${res.status}`, departures: [] });
      buf = new Uint8Array(await res.arrayBuffer());
    } catch (e) {
      return set({ status: 'unavailable', reason: 'network error reaching the MTA feed', departures: [] });
    }
    let parsed;
    try {
      parsed = parseMtaDepartures(buf, { stopId: svc.gtfsStopId, route: svc.routeFilter });
    } catch (e) {
      return set({ status: 'unavailable', reason: 'could not parse GTFS-Realtime feed', departures: [] });
    }
    if (!feedTimestampIsFresh(parsed.feedTs, svc.maxFeedAgeSeconds)) {
      return set({ status: 'unavailable', reason: 'live feed timestamp unavailable or stale', feedTs: parsed.feedTs, departures: [] });
    }
    const future = parsed.departures
      .filter(d => d.epoch * 1000 >= Date.now() - 15000) // allow 15s grace
      .map(d => ({ serviceId, when: new Date(d.epoch * 1000), epoch: d.epoch, route: d.route, live: true }))
      .sort((a, b) => a.when - b.when);
    if (!future.length) {
      return set({ status: 'unavailable', reason: 'no upcoming departures returned', feedTs: parsed.feedTs, departures: [] });
    }
    set({ status: 'live', feedTs: parsed.feedTs, departures: future });
  },

  // Human-readable summary of a service leg for display.
  describeService(serviceId) {
    const svc = this.service(serviceId);
    if (!svc) return null;
    const op = this.operator(svc.operator);
    return {
      serviceId,
      operatorId: svc.operator,
      operatorName: op ? op.name : svc.operator,
      operatorShort: op ? op.shortName : svc.operator,
      operatorColor: op ? op.color : '#8b5cf6',
      originName: (this.station(svc.origin) || {}).name || svc.origin,
      destinationName: (this.station(svc.destination) || {}).name || svc.destination,
      direction: svc.direction,
      line: svc.line
    };
  },

  // Does this service run on the given day? (0=Sun..6=Sat)
  runsOn(serviceId, date) {
    const svc = this.service(serviceId);
    if (!svc) return false;
    if (svc.dataBasis === 'scheduled' || svc.dataBasis === 'demo') {
      const cals = svc.calendars || {};
      return (svc.trips || []).some(t => calendarActiveOn(cals[t.cal], date));
    }
    const days = Array.isArray(svc.validDays) ? svc.validDays : [0, 1, 2, 3, 4, 5, 6];
    return days.includes(date.getDay());
  },

  // SCHEDULED upcoming departures: expand real trips over calendar days, honoring
  // weekly patterns, add/except exceptions, and after-midnight (>=24:00) GTFS times.
  // We start one day in the PAST so an overnight trip from yesterday's service date
  // (e.g. a 25:49 = 01:49-next-day departure) is still offered early in the morning.
  // Each item carries both `when` (board) and `arr` (alight) for transfer math.
  _schedUpcoming(svc, now, lookaheadDays, afterTime) {
    const cals = svc.calendars || {};
    const minToday = afterTime ? toMinutes(afterTime) : null;
    const out = [];
    for (let d = -1; d <= lookaheadDays; d++) {
      const day = new Date(now);
      day.setDate(now.getDate() + d);
      day.setHours(0, 0, 0, 0);
      for (const t of (svc.trips || [])) {
        if (!calendarActiveOn(cals[t.cal], day)) continue;
        if (d === 0 && minToday != null && (t.depMin % 1440) < minToday) continue;
        const when = new Date(day.getTime() + t.depMin * 60000);
        if (when.getTime() < now.getTime()) continue;
        const arr = (t.arrMin != null) ? new Date(day.getTime() + t.arrMin * 60000) : null;
        out.push({ serviceId: svc.id, hhmm: minToClock(t.depMin), when, arr, scheduled: true });
      }
      if (out.length >= 8) break;
    }
    out.sort((a, b) => a.when - b.when);
    return out.slice(0, 8);
  },

  // Core seam: upcoming departures for a service as absolute Date timestamps,
  // searching today and the next few valid days. Returns soonest-first.
  // `afterTime` (optional "HH:MM") filters out departures earlier than it today.
  upcomingDepartures(serviceId, now, { lookaheadDays = 7, afterTime = null } = {}) {
    const svc = this.service(serviceId);
    if (!svc) return [];
    if (svc.dataBasis === 'scheduled' || svc.dataBasis === 'demo') return this._schedUpcoming(svc, now, lookaheadDays, afterTime);
    if (!Array.isArray(svc.departures)) return [];
    const out = [];
    const minToday = afterTime ? toMinutes(afterTime) : null;

    for (let d = 0; d <= lookaheadDays; d++) {
      const day = new Date(now);
      day.setDate(now.getDate() + d);
      day.setHours(0, 0, 0, 0);
      if (!this.runsOn(serviceId, day)) continue;

      for (const hhmm of svc.departures) {
        const mins = toMinutes(hhmm);
        if (mins == null) continue;
        if (d === 0 && minToday != null && mins < minToday) continue; // respect preferred window today
        const when = new Date(day);
        when.setMinutes(mins);
        if (when.getTime() >= now.getTime()) {
          out.push({ serviceId, hhmm, when });
        }
      }
      if (out.length >= 6) break; // enough for "next" + "following"
    }
    out.sort((a, b) => a.when - b.when);
    return out;
  },

  // Transfer-aware departures for a CONNECTING leg. Given the scheduled arrival
  // of the inbound train, return only onward departures a rider could actually
  // catch: those at/after (arrival + minimum transfer buffer). Each is annotated
  // with transferWindowMin (minutes from arrival to this departure). This is how
  // we avoid recommending an infeasible connection (e.g. a train 1 min after you
  // step off). Anchored on the scheduled arrival — NOT the device clock.
  onwardDepartures(serviceId, prevArrival, { minBufferMin = MIN_TRANSFER_BUFFER_MIN, lookaheadDays = 7 } = {}) {
    if (!prevArrival) return [];
    const anchor = new Date(prevArrival.getTime() + minBufferMin * 60000);
    return this.upcomingDepartures(serviceId, anchor, { lookaheadDays })
      .map(d => Object.assign({}, d, { transferWindowMin: Math.round((d.when - prevArrival) / 60000) }));
  },

  // Find a SCHEDULED service covering the SAME origin+destination stations as a
  // given (mock) service. Used to safely migrate saved commutes onto published
  // schedules WITHOUT ever changing the stations/destination. Returns an id or null.
  scheduledEquivalentOf(serviceId) {
    const m = this.service(serviceId);
    if (!m || m.dataBasis === 'scheduled' || m.dataBasis === 'demo' || m.live) return null;
    const sc = this.doc.services.find(s =>
      s.dataBasis === 'scheduled' && s.origin === m.origin && s.destination === m.destination);
    return sc ? sc.id : null;
  },

  // All scheduled trips for a service that run on a given service date, as absolute
  // {dep, arr, hhmm} (overnight-aware: depMin/arrMin may exceed 24h). Returns [] for
  // non-scheduled services (mock/live) because the arrive-by planner needs arrivals.
  tripsOn(serviceId, date) {
    const svc = this.service(serviceId);
    if (!svc || !(svc.dataBasis === 'scheduled' || svc.dataBasis === 'demo') || !Array.isArray(svc.trips)) return [];
    const cals = svc.calendars || {};
    const mid = midnightOf(date);
    const out = [];
    for (const t of svc.trips) {
      if (!calendarActiveOn(cals[t.cal], date)) continue;
      const dep = new Date(mid.getTime() + t.depMin * 60000);
      const arr = (t.arrMin != null) ? new Date(mid.getTime() + t.arrMin * 60000) : null;
      out.push({ dep, arr, hhmm: minToClock(t.depMin) });
    }
    out.sort((a, b) => a.dep - b.dep);
    return out;
  },

  // Distinct scheduled departure clock times for a service that RUN on at least
  // one of the given weekdays (0=Sun..6=Sat) — for the commute-creation dropdown.
  // Uses the weekly calendar pattern (date-specific exceptions apply at runtime).
  scheduledDepartureTimes(serviceId, days = [0, 1, 2, 3, 4, 5, 6]) {
    const svc = this.service(serviceId);
    if (!svc || !(svc.dataBasis === 'scheduled' || svc.dataBasis === 'demo') || !Array.isArray(svc.trips)) return [];
    const cals = svc.calendars || {};
    const daySet = new Set(days);
    const times = new Set();
    for (const t of svc.trips) {
      const cal = cals[t.cal];
      if (!cal || !(cal.days || []).some(d => daySet.has(d))) continue;
      times.add(minToClock(t.depMin));
    }
    return [...times].sort();
  }
};

// ===========================================================================
//  GTFS-Realtime adapter (pure functions) for the official MTA subway feed.
//  No dependencies: a minimal protobuf wire-format decoder extracts just the
//  fields we need (FeedHeader.timestamp, TripUpdate.trip.route_id, and each
//  StopTimeUpdate.stop_id + departure/arrival time). Exposed for unit testing.
// ===========================================================================

// Read a base-128 varint starting at index i. Uses multiplication (not <<) so
// values beyond 31 bits (e.g. epoch seconds) stay exact in JS numbers.
function _pbVarint(bytes, i) {
  let shift = 1, result = 0, b;
  do { b = bytes[i++]; result += (b & 0x7f) * shift; shift *= 128; } while (b & 0x80);
  return [result, i];
}

// Walk one protobuf message, returning [{ f: fieldNumber, w: wireType, v }].
// For length-delimited fields v is a Uint8Array slice; for varints v is a number.
function _pbFields(bytes) {
  const out = [];
  let i = 0;
  const n = bytes.length;
  while (i < n) {
    let key; [key, i] = _pbVarint(bytes, i);
    const f = Math.floor(key / 8), w = key & 7;
    if (w === 0) { let v; [v, i] = _pbVarint(bytes, i); out.push({ f, w, v }); }
    else if (w === 2) { let ln; [ln, i] = _pbVarint(bytes, i); out.push({ f, w, v: bytes.subarray(i, i + ln) }); i += ln; }
    else if (w === 1) { out.push({ f, w, v: bytes.subarray(i, i + 8) }); i += 8; }
    else if (w === 5) { out.push({ f, w, v: bytes.subarray(i, i + 4) }); i += 4; }
    else throw new Error('unsupported wire type ' + w);
  }
  return out;
}

function _pbStr(u8) {
  if (typeof TextDecoder !== 'undefined') return new TextDecoder('utf-8').decode(u8);
  return Buffer.from(u8).toString('utf8'); // Node fallback (tests)
}

// Parse a GTFS-Realtime FeedMessage and return upcoming departures for one
// GTFS stop_id (e.g. '127S'), optionally filtered to a route_id (e.g. '1').
// Returns { feedTs, departures: [{ epoch, route }] } sorted soonest-first.
function parseMtaDepartures(bytes, { stopId, route = null } = {}) {
  const top = _pbFields(bytes);
  let feedTs = null;
  const departures = [];
  for (const { f, w, v } of top) {
    if (f === 1 && w === 2) {                 // FeedHeader
      for (const h of _pbFields(v)) if (h.f === 3 && h.w === 0) feedTs = h.v;
    } else if (f === 2 && w === 2) {          // FeedEntity
      let tu = null;
      for (const e of _pbFields(v)) if (e.f === 3 && e.w === 2) tu = e.v; // trip_update
      if (!tu) continue;
      let routeId = null;
      const stus = [];
      for (const t of _pbFields(tu)) {
        if (t.f === 1 && t.w === 2) {         // TripDescriptor
          for (const d of _pbFields(t.v)) if (d.f === 5 && d.w === 2) routeId = _pbStr(d.v);
        } else if (t.f === 2 && t.w === 2) {  // StopTimeUpdate (repeated)
          stus.push(t.v);
        }
      }
      if (route && routeId !== route) continue;
      for (const stu of stus) {
        let sid = null, depT = null, arrT = null;
        for (const s of _pbFields(stu)) {
          if (s.f === 4 && s.w === 2) sid = _pbStr(s.v);               // stop_id
          else if (s.f === 3 && s.w === 2) {                           // departure event
            for (const x of _pbFields(s.v)) if (x.f === 2 && x.w === 0) depT = x.v;
          } else if (s.f === 2 && s.w === 2) {                         // arrival event
            for (const x of _pbFields(s.v)) if (x.f === 2 && x.w === 0) arrT = x.v;
          }
        }
        const t = depT || arrT;
        if (sid === stopId && t) departures.push({ epoch: t, route: routeId });
      }
    }
  }
  departures.sort((a, b) => a.epoch - b.epoch);
  return { feedTs, departures };
}

// ---- Time helpers ----------------------------------------------------------

function toMinutes(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm).trim());
  if (!m) return null;
  const h = +m[1], min = +m[2];
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

function fmtClock(date) {
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function fmtCountdown(ms) {
  if (ms < 0) ms = 0;
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = n => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// ---- SCHEDULED (GTFS) helpers ---------------------------------------------

// Local-date key "YYYYMMDD" for a Date (used to match GTFS calendar bounds +
// add/except exception dates against the rider's day).
function ymd(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

// Is a compact calendar active on `date`? add[] forces service on; otherwise the
// date must fall within [start,end], match a weekday, and not be in except[].
function calendarActiveOn(cal, date) {
  if (!cal) return false;
  const key = ymd(date);
  if (Array.isArray(cal.add) && cal.add.includes(key)) return true;
  if (cal.start && key < cal.start) return false;
  if (cal.end && key > cal.end) return false;
  if (Array.isArray(cal.except) && cal.except.includes(key)) return false;
  return (cal.days || []).includes(date.getDay());
}

// Minutes-after-midnight (possibly >=1440 for overnight) -> "HH:MM" clock label.
function minToClock(m) {
  const mm = ((m % 1440) + 1440) % 1440;
  return String(Math.floor(mm / 60)).padStart(2, '0') + ':' + String(mm % 60).padStart(2, '0');
}

// Local midnight of a date, and a date shifted by whole days (DST-safe enough for
// commute planning). Used by the arrive-by planner to anchor service dates.
function midnightOf(date) { const d = new Date(date); d.setHours(0, 0, 0, 0); return d; }
function addDays(date, n) { const d = new Date(date); d.setDate(d.getDate() + n); return d; }

// Minimum in-station transfer buffer we require a rider to have (minutes). This
// is the SAFETY floor and is distinct from the actual scheduled gap between a
// train's arrival and the next train's departure (the "transfer window").
const MIN_TRANSFER_BUFFER_MIN = 4;

// Assess a connection: `arr` = alighting time of the inbound leg, `dep` =
// departure of the onward leg. Returns the actual window and whether it clears
// the required minimum buffer. windowMin (e.g. 9) is NOT the buffer (e.g. 4).
function transferAssessment(arr, dep, minBufferMin = MIN_TRANSFER_BUFFER_MIN) {
  if (!arr || !dep) return null;
  const windowMin = Math.round((dep.getTime() - arr.getTime()) / 60000);
  return { windowMin, minBufferMin, feasible: windowMin >= minBufferMin };
}

// ---- Persistence (safe if storage unavailable) -----------------------------

function sampleToCommute(c) {
  const out = {
    id: c.id,
    name: c.name,
    recurringDays: c.recurringDays.slice(),
    legs: c.legs.map(l => ({ serviceId: l.serviceId, preferredTime: l.preferredTime }))
  };
  // Carry arrive-by scheduling fields when the sample provides them (Phase C).
  if (c.scheduleMode) out.scheduleMode = c.scheduleMode;
  if (c.arrivalGoal != null) out.arrivalGoal = c.arrivalGoal;
  if (Number.isFinite(c.arrivalBuffer)) out.arrivalBuffer = c.arrivalBuffer;
  if (Number.isFinite(c.walkMinutes)) out.walkMinutes = c.walkMinutes;
  if (c.destinationLabel) out.destinationLabel = c.destinationLabel;
  if (c.demo) out.demo = true;
  return out;
}

// Demo commutes (e.g. the MTA LIVE demo) live in the "Explore" area, not the
// featured journey or the "My Commutes" list.
function isDemoCommute(c) { return !!(c && (c.demo || c.id === 'live_api_demo')); }

// One-time migration: convert removed personal samples to user-owned commutes so
// existing users keep their data. New visitors never see these samples.
function migratePersonalSamples() {
  try {
    const migrated = localStorage.getItem(MIGRATION_KEY);
    if (migrated) return false; // already migrated
    
    let changed = false;
    commutes = commutes.map(c => {
      if (PERSONAL_SAMPLE_IDS.includes(c.id)) {
        // Convert to user-owned with new ID so it's clearly theirs
        changed = true;
        return { ...c, id: randId('cmt_'), _migratedFromSample: true };
      }
      return c;
    });
    
    if (changed) {
      console.log('[LinkWise] Migrated', PERSONAL_SAMPLE_IDS.length, 'personal samples to user commutes');
    }
    localStorage.setItem(MIGRATION_KEY, 'true');
    return changed;
  } catch (e) {
    console.error('[LinkWise] Migration failed:', e);
    return false;
  }
}

// Seed each sample commute AT MOST ONCE EVER (tracked in SEEDED_KEY), so renamed
// or newly-added samples never pile up as duplicates and a user's deletion is
// respected (a seeded id is never re-added). Existing localStorage is preserved.
function loadCommutes() {
  let saved = null, seeded = [];
  try { saved = JSON.parse(localStorage.getItem(COMMUTES_KEY)); } catch { saved = null; }
  try { seeded = JSON.parse(localStorage.getItem(SEEDED_KEY)) || []; } catch { seeded = []; }
  if (!Array.isArray(seeded)) seeded = [];
  commutes = Array.isArray(saved) ? saved : [];

  // Run one-time migration for existing users
  const migrated = migratePersonalSamples();

  let changed = !Array.isArray(saved) || migrated;
  for (const s of ScheduleService.sampleCommutes) {
    // Bundled timetable samples are examples, not commutes the visitor saved.
    // Keep previously saved records and seed only the legacy demo entries.
    if (!isDemoCommute(s)) continue;
    if (seeded.includes(s.id)) continue;             // already seeded once — never again
    if (!commutes.some(c => c.id === s.id)) { commutes.push(sampleToCommute(s)); }
    seeded.push(s.id);
    changed = true;
  }
  // De-dupe by id defensively (guards against any legacy accumulation).
  const seen = new Set();
  const before = commutes.length;
  commutes = commutes.filter(c => (c && !seen.has(c.id)) ? (seen.add(c.id), true) : false);
  if (commutes.length !== before) changed = true;

  if (changed) { saveCommutes(); try { localStorage.setItem(SEEDED_KEY, JSON.stringify(seeded)); } catch {} }
}
function saveCommutes() {
  try {
    localStorage.setItem(COMMUTES_KEY, JSON.stringify(commutes));
  } catch (e) {
    if (e.name === 'QuotaExceededError') {
      showToast('⚠ Storage full — delete old commutes to free space', 'error');
    } else {
      showToast('Save failed · Check storage settings', 'error');
    }
    console.error('[LinkWise] saveCommutes failed:', e);
    return false;
  }
  showToast('✓ Saved', 'success');
  return true;
}

function randId(prefix) {
  return prefix + Math.random().toString(36).slice(2, 8);
}

// ===========================================================================
//  Dashboard suggestion: pick the most relevant commute for "now".
// ===========================================================================

// Score each commute by how soon its first leg departs today (running services
// only). The soonest upcoming first-leg wins; commutes not running today sink.
function suggestCommuteId(now) {
  let best = null;
  const userCommutes = commutes.filter(c => !isDemoCommute(c)); // featured excludes demos
  for (const c of userCommutes) {
    if (!c.legs.length) continue;
    // Use each commute's OWN scheduling mode + next occurrence (arrival-goal aware).
    const plan = commutePlan(c, now);
    if (!plan.feasible) continue;
    const msAway = Math.max(0, (plan.board - now) / 60000); // minutes until departure
    // Ranking (smaller = more relevant), in strict priority order:
    //   1) a journey happening TODAY beats one on a future day;
    //   2) AMONG today's journeys, a more day-SPECIFIC one wins (e.g. a Monday-only
    //      commute is "the plan for Monday" vs a runs-every-weekday commute) — this
    //      is recurrence-based, not hardcoded to any particular commute;
    //   3) then the soonest departure. For future days, rank purely by soonest
    //      occurrence (so tomorrow beats next week).
    const specificity = (Array.isArray(c.recurringDays) && c.recurringDays.length) ? c.recurringDays.length : 7;
    const score = (plan.isToday ? 0 : 1e15) + (plan.isToday ? specificity * 1e12 : 0) + msAway;
    if (!best || score < best.score) best = { id: c.id, score };
  }
  return best?.id || userCommutes[0]?.id || commutes.find(c => c.id !== 'live_api_demo')?.id || null;
}

// ===========================================================================
//  Rendering
// ===========================================================================

let mtaTechnicalDemo = null;
const STARTUP_CHOICE_KEY = 'linkwise.startup-choice';
const DEMO_VISITED_KEY = 'linkwise.demo-visited';
const DEMO_DAYS = [0, 1, 2, 3, 4, 5, 6];
const DEMO_ROUND_TRIP_ID = 'demo_day_round_trip';
const demoRoundTrip = ['outbound', 'return'].map(direction => ({
  id: 'demo_day_' + direction,
  roundTripId: DEMO_ROUND_TRIP_ID,
  name: direction === 'outbound' ? 'Demo commute to New York' : 'Demo commute to New Jersey',
  demo: true,
  recurringDays: DEMO_DAYS,
  scheduleMode: 'next_available',
  walkMinutes: 0,
  legs: [1, 2].map(number => ({ serviceId: 'demo_day_' + direction + '_' + number, preferredTime: 'next' }))
}));

function addDemoRoundTripSchedule() {
  // Invented all-day service for the guided example, including weekends.
  // Separate IDs keep this from replacing real or existing demo schedules.
  const routes = [
    ['HBLR', 'hblr_port_imperial', 'hblr_hoboken', 'Toward Hoboken', 'Light Rail', 0, 12],
    ['PATH', 'path_hoboken', 'path_33rd', 'Toward 33rd Street', 'PATH', 18, 20],
    ['PATH', 'path_33rd', 'path_hoboken', 'Toward Hoboken', 'PATH', 8, 20],
    ['HBLR', 'hblr_hoboken', 'hblr_port_imperial', 'Toward Port Imperial', 'Light Rail', 14, 12]
  ];
  const start = '20250101', end = '20301231';
  ScheduleService.addScheduledDoc({
    _meta: { dataBasis: 'demo', serviceStart: start, serviceEnd: end },
    services: demoRoundTrip.flatMap(c => c.legs).map(({ serviceId }, i) => {
      const [operator, origin, destination, direction, line, offset, duration] = routes[i];
      return {
        id: serviceId, operator, origin, destination, direction, line,
        dataBasis: 'demo', demoOnly: true,
        calendars: { daily: { days: DEMO_DAYS, start, end, add: [], except: [] } },
        trips: Array.from({ length: 72 }, (_, n) => {
          const depMin = n * 20 + offset;
          return { cal: 'daily', depMin, arrMin: depMin + duration };
        })
      };
    })
  });
}

function startDemoCommute(direction = 0) {
  activateCommute(demoRoundTrip[direction].id);
  switchTab('today');
  el('countdown').focus();
}

function readStartupChoice() {
  try { return localStorage.getItem(STARTUP_CHOICE_KEY); } catch { return null; }
}

function rememberStartupChoice(choice) {
  try {
    if (choice === null) localStorage.removeItem(STARTUP_CHOICE_KEY);
    else localStorage.setItem(STARTUP_CHOICE_KEY, choice);
  } catch { /* still usable for this visit */ }
}

function initialCommuteId(now, choice) {
  const saved = commutes.filter(c => !isDemoCommute(c));
  if (demoRoundTrip.some(c => c.id === choice) || saved.some(c => c.id === choice)) return choice;
  if (saved.length) return suggestCommuteId(now);
  // Honor opt-ins saved by the first Demo Day preview.
  try {
    if (!choice && localStorage.getItem(DEMO_VISITED_KEY) === 'true') return demoRoundTrip[0].id;
  } catch { /* storage unavailable */ }
  return null;
}

function beginWelcomeSetup() {
  rememberStartupChoice('create');
  switchTab('commutes');
  openRoundTripSetup(null);
}

function mtaDemoForLocation(hash) {
  if (hash !== '#explore-mta') return null;
  const demo = ScheduleService.sampleCommutes.find(sample => sample.id === 'live_api_demo');
  return demo?.legs?.length === 1 && ScheduleService.isLive(demo.legs[0].serviceId) ? sampleToCommute(demo) : null;
}

function activeCommute() {
  return mtaTechnicalDemo || demoRoundTrip.find(c => c.id === activeCommuteId) ||
    commutes.find(c => c.id === activeCommuteId) || null;
}

// Resolve the chosen departure for a leg: the next departure at/after its
// preferred time (today), else the next available.
function legDepartures(leg, now) {
  // LIVE legs read from the real-time cache (populated by the background poller).
  if (ScheduleService.isLive(leg.serviceId)) {
    const st = ScheduleService.liveState(leg.serviceId);
    if (st.status !== 'live') return [];
    return st.departures.filter(d => d.when >= now);
  }
  const preferred = leg.preferredTime && leg.preferredTime !== 'next' ? leg.preferredTime : null;
  // Always fetch the raw next departures (soonest first).
  const next = ScheduleService.upcomingDepartures(leg.serviceId, now, { lookaheadDays: 7 });
  if (!preferred) return next;
  // With a preferred time, bias toward the first departure >= preferred today,
  // but still fall through to next available once that has passed.
  const biased = ScheduleService.upcomingDepartures(leg.serviceId, now, { lookaheadDays: 7, afterTime: preferred });
  return biased.length ? biased : next;
}

// Transfer-aware departure selection for the active leg. Leg 1 is anchored on the
// device clock (+ the rider's preferred time). A CONNECTING leg is anchored on
// the SCHEDULED ARRIVAL of the train the rider boarded for the previous leg, so
// we only offer departures reachable within the minimum transfer buffer (never
// the device clock alone). Falls back to Build 2 behavior when the previous leg
// has no scheduled arrival (e.g. a MOCK or LIVE inbound leg).
//   returns { deps:[...], transfer: null | { prevArr, buffer, station, windowMin,
//             feasible, soonest, soonestWindowMin } }
function selectLegDepartures(c, i, now) {
  const leg = c.legs[i];
  // LIVE legs always read the real-time cache (Build 2 behavior preserved).
  if (ScheduleService.isLive(leg.serviceId)) {
    return { deps: legDepartures(leg, now), transfer: null, plan: null };
  }
  // Leg 1 is chosen by the commute's scheduling mode (arrive-by / fixed /
  // next-available) via commutePlan — NOT simply "next train after the clock".
  if (i === 0) {
    const plan = commutePlan(c, now);
    if (!plan.feasible) return { deps: [], transfer: null, plan };
    const deps = ScheduleService.upcomingDepartures(leg.serviceId, plan.board, { lookaheadDays: 8 });
    return { deps, transfer: null, plan };
  }
  const prev = legBoarded[i - 1];
  if (!prev || !prev.arr) {
    return { deps: legDepartures(leg, now), transfer: null, plan: null };
  }
  const buffer = MIN_TRANSFER_BUFFER_MIN;
  const feasible = ScheduleService.onwardDepartures(leg.serviceId, prev.arr, { minBufferMin: buffer });
  // Don't show a feasible train that has already left in real time; keep rolling.
  const upcoming = feasible.filter(d => d.when.getTime() >= now.getTime() - 15000);
  const deps = upcoming.length ? upcoming : feasible;
  const info = ScheduleService.describeService(leg.serviceId);
  const soonest = ScheduleService.upcomingDepartures(leg.serviceId, prev.arr, { lookaheadDays: 7 })[0] || null;
  const transfer = {
    prevArr: prev.arr,
    buffer,
    station: info ? info.originName : '',
    windowMin: deps[0] ? Math.round((deps[0].when - prev.arr) / 60000) : null,
    feasible: deps.length > 0,
    soonest,
    soonestWindowMin: soonest ? Math.round((soonest.when - prev.arr) / 60000) : null
  };
  return { deps, transfer, plan: null };
}

// ---- Safe migration of saved commutes onto SCHEDULED services ---------------

// Does this commute have at least one leg with a SCHEDULED equivalent it isn't
// already using? (i.e. is an opt-in migration available?)
function commuteHasScheduledEquivalent(commute) {
  return (commute.legs || []).some(l => ScheduleService.scheduledEquivalentOf(l.serviceId));
}

// Return a COPY of the commute with mappable legs repointed to their SCHEDULED
// equivalents. Preserves id, name, recurringDays, and each leg's preferredTime.
// Legs without a same-origin/same-destination scheduled equivalent are left as-is
// (never silently re-routed to a different destination). Pure: no persistence here.
function migrateCommuteToScheduled(commute) {
  const legs = (commute.legs || []).map(l => {
    const eq = ScheduleService.scheduledEquivalentOf(l.serviceId);
    return eq ? Object.assign({}, l, { serviceId: eq }) : Object.assign({}, l);
  });
  const changed = legs.some((l, i) => l.serviceId !== commute.legs[i].serviceId);
  return { commute: Object.assign({}, commute, { legs }), changed };
}

// ===========================================================================
//  ARRIVE-BY scheduling (Phase C). A recurring commute can be scheduled three
//  ways. Nothing here mutates stored commutes; effective settings are derived.
// ===========================================================================

const DEFAULT_ARRIVAL_BUFFER_MIN = 10;   // arrive this many minutes before the target
const DEFAULT_WALK_MIN = 0;              // 0 = no walking time entered (not "no walk needed")

// Effective scheduling mode. Stored mode wins; otherwise infer legacy behavior so
// existing saved commutes are preserved exactly (fixed if leg 1 has a set time,
// else next-available). Never persists anything.
function commuteMode(c) {
  if (c && (c.scheduleMode === 'arrive_by' || c.scheduleMode === 'fixed' || c.scheduleMode === 'next_available')) return c.scheduleMode;
  const l0 = c && c.legs && c.legs[0];
  if (l0 && l0.preferredTime && l0.preferredTime !== 'next') return 'fixed';
  return 'next_available';
}
function commuteArrivalBuffer(c) { return Number.isFinite(c && c.arrivalBuffer) ? c.arrivalBuffer : DEFAULT_ARRIVAL_BUFFER_MIN; }
function commuteWalkMinutes(c) { return Number.isFinite(c && c.walkMinutes) ? c.walkMinutes : DEFAULT_WALK_MIN; }

// All departures of a service on a given date as {when, arr, hhmm}. Scheduled
// services carry real arrivals; mock services are expanded from their departures[]
// (no arrival — arrive-by won't accept them).
function departuresOnDate(serviceId, date) {
  if (ScheduleService.isPlanned(serviceId)) {
    return ScheduleService.tripsOn(serviceId, date).map(t => ({ when: t.dep, arr: t.arr, hhmm: t.hhmm }));
  }
  const svc = ScheduleService.service(serviceId);
  if (!svc || !Array.isArray(svc.departures) || !ScheduleService.runsOn(serviceId, date)) return [];
  const mid = midnightOf(date);
  return svc.departures.map(hhmm => {
    const mm = toMinutes(hhmm);
    return { when: new Date(mid.getTime() + mm * 60000), arr: null, hhmm };
  });
}

// The specific leg-1 train at a fixed clock time on a date (>= now if today).
function fixedBoardOn(serviceId, date, prefMin, now) {
  let list = departuresOnDate(serviceId, date);
  if (prefMin != null) list = list.filter(x => toMinutes(x.hhmm) === prefMin);
  if (now) list = list.filter(x => x.when.getTime() >= now.getTime());
  list.sort((a, b) => a.when - b.when);
  return list[0] || null;
}

// Backward arrive-by planner for ONE service date. Works from the destination
// deadline (target − arrival buffer − walking time) back through every leg,
// enforcing the minimum transfer buffer, and prefers the LATEST feasible initial
// departure (so it never recommends an unrelated early-morning first train).
// Requires every leg to be SCHEDULED (we need real arrivals). Pure / no mutation.
function planArriveBy(commute, date, { arrivalBuffer = DEFAULT_ARRIVAL_BUFFER_MIN, walkMinutes = DEFAULT_WALK_MIN, minTransferBuffer = MIN_TRANSFER_BUFFER_MIN } = {}) {
  const goalMin = toMinutes(commute.arrivalGoal);
  if (goalMin == null) return { feasible: false, reason: 'no target arrival time set' };
  if (!commute.legs.length || !commute.legs.every(l => ScheduleService.isPlanned(l.serviceId))) {
    return { feasible: false, reason: 'arrive-by needs scheduled or demo data for every leg' };
  }
  const mid = midnightOf(date);
  const deadlineFinal = new Date(mid.getTime() + (goalMin - arrivalBuffer - walkMinutes) * 60000);
  const chosen = new Array(commute.legs.length).fill(null);
  let deadline = deadlineFinal;
  for (let i = commute.legs.length - 1; i >= 0; i--) {
    const sid = commute.legs[i].serviceId;
    // Candidates: trips on the service date, plus ONLY overnight carry-over trips
    // from the previous service date (those arriving after midnight on `date`) —
    // never an ordinary previous-day daytime train.
    const mid0 = midnightOf(date).getTime();
    const prevOvernight = ScheduleService.tripsOn(sid, addDays(date, -1))
      .filter(t => t.arr && t.arr.getTime() >= mid0);
    const cands = [...prevOvernight, ...ScheduleService.tripsOn(sid, date)]
      .filter(t => t.arr && t.arr.getTime() <= deadline.getTime());
    if (!cands.length) return { feasible: false, reason: 'no connection arrives in time', failedLeg: i };
    cands.sort((a, b) => b.dep - a.dep);      // latest feasible departure first
    const pick = cands[0];
    chosen[i] = pick;
    deadline = new Date(pick.dep.getTime() - minTransferBuffer * 60000);
  }
  return {
    feasible: true, date, legs: chosen, board: chosen[0].dep,
    finalArrive: chosen[chosen.length - 1].arr, targetMin: goalMin,
    arrivalBuffer, walkMinutes, deadlineFinal
  };
}

// Resolve the NEXT occurrence of a recurring commute: which service date to show
// and the recommended boarding time for leg 1, honoring the scheduling mode,
// recurring days, and service calendars. Looks up to 8 days ahead. Returns
//   { mode, feasible, date, isToday, board, finalArrive, targetMin, plan, buffer, walk, reason }
function commutePlan(commute, now) {
  const mode = commuteMode(commute);
  const buffer = commuteArrivalBuffer(commute);
  const walk = commuteWalkMinutes(commute);
  const base = { mode, buffer, walk };
  if (!commute.legs || !commute.legs.length) return Object.assign({ feasible: false, reason: 'no legs' }, base);
  const leg0 = commute.legs[0].serviceId;

  for (let d = 0; d <= 8; d++) {
    const date = addDays(now, d);
    const recurs = !Array.isArray(commute.recurringDays) || !commute.recurringDays.length || commute.recurringDays.includes(date.getDay());
    if (!recurs) continue;

    if (mode === 'arrive_by') {
      const plan = planArriveBy(commute, date, { arrivalBuffer: buffer, walkMinutes: walk });
      if (!plan.feasible) continue;
      if (d === 0 && plan.board.getTime() < now.getTime()) continue; // today's last feasible train already left
      return Object.assign({ feasible: true, date, isToday: d === 0, board: plan.board, finalArrive: plan.finalArrive, targetMin: plan.targetMin, plan }, base);
    }
    if (mode === 'fixed') {
      const pref = commute.legs[0].preferredTime;
      const prefMin = (pref && pref !== 'next') ? toMinutes(pref) : null;
      const b = fixedBoardOn(leg0, date, prefMin, d === 0 ? now : null);
      if (!b) continue;
      return Object.assign({ feasible: true, date, isToday: d === 0, board: b.when, finalArrive: null, plan: null }, base);
    }
    // next_available
    // BUG FIX (Phase 3 final data correction, Issue 2 root cause): when
    // d === 0, ScheduleService.upcomingDepartures(leg0, now) searches its OWN
    // multi-day window (default lookaheadDays: 7) and happily returns a
    // departure on a LATER day if none remain today -- so `deps.length` being
    // non-empty did NOT mean a departure exists TODAY. Combined with the
    // `isToday: d === 0` label below, this wrongly reported a tomorrow (or
    // later) departure as "today" (found via findReturnCommute()'s new
    // recurrence check: a morning-only commute whose last today departure had
    // already passed was still reported isToday:true, with `board` actually
    // being tomorrow's train). Constraining the d === 0 lookup to
    // lookaheadDays: 0 makes it correctly report "nothing left today" and let
    // the outer day loop (d = 1, 2, ...) find the real next day -- which
    // already correctly sets isToday: false.
    // Phase 4 (Commutes screen): an OPTIONAL, purely additive `departAfter`
    // ("HH:MM") preference -- e.g. the weekly schedule's evening "leave at or
    // after 5:00 PM" target. Absent on every pre-existing saved commute, so
    // behavior for all of them is completely unchanged. When present, it's
    // applied as a recurring per-day floor via the EXISTING afterTime option
    // (already supported by ScheduleService.upcomingDepartures/_schedUpcoming)
    // -- not a new lookup mechanism, and not a rewrite of the journey engine.
    const afterTime = (typeof commute.departAfter === 'string' && toMinutes(commute.departAfter) != null) ? commute.departAfter : null;
    const deps = ScheduleService.isLive(leg0)
      ? legDepartures(commute.legs[0], now)
      : ScheduleService.upcomingDepartures(leg0, d === 0 ? now : midnightOf(date), d === 0
          ? Object.assign({ lookaheadDays: 0 }, afterTime ? { afterTime } : null)
          : (afterTime ? { afterTime } : undefined));
    if (!deps.length) continue;
    return Object.assign({ feasible: true, date, isToday: d === 0, board: deps[0].when, finalArrive: null, plan: null }, base);
  }
  return Object.assign({
    feasible: false,
    reason: mode === 'arrive_by'
      ? `No journey arrives by ${esc(commute.arrivalGoal || 'your target')} within the next week of service.`
      : 'No upcoming departure found in the next week of service.'
  }, base);
}

// ===========================================================================
//  Journey map + full breakdown (Phase: Monday flagship). Everything here is a
//  SCHEMATIC derived from published static station coordinates — NOT GPS, NOT a
//  live train position. No external map tiles / dependencies.
// ===========================================================================

// Public static station coordinates (from the official PATH + NJ TRANSIT GTFS
// stops). Used only to lay out the schematic; not a redistribution of timetables.
const STATION_GEO = {
  hblr_port_imperial: { lat: 40.7759, lon: -74.0129 },
  hblr_hoboken: { lat: 40.7341, lon: -74.0292 },
  path_hoboken: { lat: 40.7359, lon: -74.0292 },
  path_9th: { lat: 40.7342, lon: -73.9991 },
  path_33rd: { lat: 40.7491, lon: -73.9883 },
  path_newport: { lat: 40.7270, lon: -74.0338 }
};
// Approx coordinates for named final destinations reached on foot (for the map).
const DEST_GEO = { NYU: { lat: 40.7295, lon: -73.9965 } };

// Short label for the map (drops "Terminal"/"Light Rail Station" noise).
function shortStationLabel(name) {
  return String(name).replace(/ Terminal.*/i, '').replace(/ HBLR Station/i, '').replace(/ Light Rail Station/i, '').replace(/ Street$/i, ' St');
}

// Ordered journey nodes: first leg's origin, each leg's destination (transfer
// station appears once), and — when the commute has a named walk destination —
// a trailing WALK node (dashed segment). Each node carries a kind: 'rail'|'walk'.
function journeyNodes(c) {
  const nodes = [];
  const add = (sid, kind) => {
    const st = ScheduleService.station(sid);
    const geo = STATION_GEO[sid] || null;
    nodes.push({ id: sid, name: st ? st.name : sid, lat: geo ? geo.lat : null, lon: geo ? geo.lon : null, kind: kind || 'rail' });
  };
  const s0 = ScheduleService.service(c.legs[0].serviceId);
  if (s0) add(s0.origin, 'rail');
  for (const l of c.legs) { const s = ScheduleService.service(l.serviceId); if (s) add(s.destination, 'rail'); }
  if (c.destinationLabel) {
    const geo = DEST_GEO[c.destinationLabel] || null;
    const last = nodes[nodes.length - 1];
    nodes.push({ id: '__dest', name: c.destinationLabel, lat: geo ? geo.lat : (last ? last.lat : null), lon: geo ? geo.lon : (last ? last.lon : null), kind: 'walk' });
  }
  return nodes;
}

function legColorOf(serviceId) {
  const info = ScheduleService.describeService(serviceId);
  return info ? info.operatorColor : '#8b5cf6';
}

// Compact inline-SVG schematic. Active leg highlighted (violet), completed legs
// shown teal with a check; upcoming legs use the operator color, dimmed.
function journeyMapSvg(c, activeIdx, boarded) {
  const nodes = journeyNodes(c);
  if (nodes.length < 2) return '';
  const n = nodes.length;
  const W = 320, H = 96, padX = 26, topPad = 22, railY = 40;
  // Sequence left-to-right with EVEN spacing (guarantees order + no label overlap);
  // nudge y by latitude so it still reads geographically (north a bit higher).
  const lats = nodes.map(nd => (nd.lat != null ? nd.lat : null)).filter(v => v != null);
  const minLat = lats.length ? Math.min(...lats) : 0, maxLat = lats.length ? Math.max(...lats) : 1;
  const spanLat = (maxLat - minLat) || 1e-6;
  const xy = nodes.map((nd, i) => {
    const x = padX + (n === 1 ? 0 : i / (n - 1) * (W - 2 * padX));
    const yJitter = nd.lat != null ? (1 - (nd.lat - minLat) / spanLat) * 14 - 7 : 0; // +/-7px by latitude
    return { x, y: railY + yJitter };
  });

  // Segment i connects node i -> node i+1. Rail legs map to c.legs[i]; the final
  // WALK segment (to the destination node) is always dashed + neutral violet.
  let lines = '';
  for (let i = 0; i < n - 1; i++) {
    const a = xy[i], b = xy[i + 1];
    const isWalk = nodes[i + 1].kind === 'walk';
    const completed = i < activeIdx;
    const active = i === activeIdx && !isWalk;
    let color, dash = '', w = 4, op = '1';
    if (isWalk) { color = '#8b5cf6'; dash = ' stroke-dasharray="2 5" stroke-linecap="round"'; w = 3; op = activeIdx >= c.legs.length ? '1' : '0.55'; }
    else if (completed) { color = '#14b8a6'; }
    else { color = legColorOf(c.legs[i].serviceId); if (active) { w = 6; } else { op = '0.4'; } }
    lines += `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke="${color}" stroke-width="${w}" opacity="${op}" stroke-linecap="round"${dash} />`;
    if (active) lines += `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke="#7c3aed" stroke-width="1.5" opacity="0.5" />`;
  }

  let dots = '';
  nodes.forEach((nd, i) => {
    const p = xy[i];
    const walk = nd.kind === 'walk';
    const done = i < activeIdx || (walk && activeIdx >= c.legs.length);
    const current = i === activeIdx && !walk;
    const fill = done ? '#14b8a6' : current ? '#7c3aed' : (walk ? '#ede9fe' : '#ffffff');
    const stroke = done ? '#14b8a6' : current ? '#7c3aed' : (walk ? '#8b5cf6' : '#c9bda4');
    const r = current ? 6.5 : 5;
    dots += `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="2" />`;
    if (done) dots += `<path d="M${(p.x - 2.4).toFixed(1)} ${p.y.toFixed(1)} l1.7 1.8 l3 -3.4" stroke="#fff" stroke-width="1.5" fill="none" stroke-linecap="round" stroke-linejoin="round" />`;
    // Labels alternate above/below to avoid collisions on narrow screens.
    const below = i % 2 === 0;
    const ly = below ? H - 8 : 12;
    const anchor = i === 0 ? 'start' : (i === n - 1 ? 'end' : 'middle');
    const lx = i === 0 ? p.x - 3 : (i === n - 1 ? p.x + 3 : p.x);
    dots += `<text x="${lx.toFixed(1)}" y="${ly}" text-anchor="${anchor}" font-size="9.5" font-weight="700" fill="${walk ? '#7c3aed' : '#4b4556'}">${walk ? 'Walk · ' : ''}${esc(shortStationLabel(nd.name))}</text>`;
  });

  return `
    <div class="cd-map">
      <svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Schematic journey map, in sequence; active leg highlighted; final walk dashed">${lines}${dots}</svg>
      <div class="cd-map-cap">Schematic journey map — sequence only, not live train position or GPS</div>
    </div>`;
}

// Full journey breakdown from an arrive-by plan. Separates official SCHEDULED
// transit times from the user-entered walking assumption.
function journeyBreakdown(c, planLike, walkMin) {
  // Accept either a raw planArriveBy result (has .legs) or a commutePlan wrapper
  // (legs live under .plan).
  const plan = (planLike && Array.isArray(planLike.legs)) ? planLike
    : (planLike && planLike.plan && Array.isArray(planLike.plan.legs)) ? planLike.plan : null;
  if (!plan || !plan.feasible || !Array.isArray(plan.legs)) return null;
  const legs = plan.legs.map((t, i) => {
    const info = ScheduleService.describeService(c.legs[i].serviceId);
    return {
      operator: info ? info.operatorName : '', short: info ? info.operatorShort : '',
      color: info ? info.operatorColor : '#8b5cf6',
      origin: info ? info.originName : '', dest: info ? info.destinationName : '',
      dep: t.dep, arr: t.arr, rideMin: Math.round((t.arr - t.dep) / 60000)
    };
  });
  const transfers = [];
  for (let i = 0; i < plan.legs.length - 1; i++) {
    transfers.push({
      station: legs[i].dest,
      waitMin: Math.round((plan.legs[i + 1].dep - plan.legs[i].arr) / 60000),
      bufferMin: MIN_TRANSFER_BUFFER_MIN
    });
  }
  const departure = plan.legs[0].dep;
  const reachStation = plan.legs[plan.legs.length - 1].arr;
  const walk = walkMin || 0;
  const destArrive = new Date(reachStation.getTime() + walk * 60000);
  const targetDate = new Date(midnightOf(plan.date).getTime() + plan.targetMin * 60000);
  return {
    legs, transfers, departure, reachStation, walk, destArrive,
    totalMin: Math.round((destArrive - departure) / 60000),
    transitMin: Math.round((reachStation - departure) / 60000),
    targetDate, arriveEarlyMin: Math.round((targetDate - destArrive) / 60000)
  };
}

// HTML for the full-journey detail panel (Monday flagship). `destName` is the
// user's final destination label (e.g. "NYU").
function journeyPanelHtml(bd, destName, basis) {
  const basisLabel = basis === 'demo' ? 'DEMO (simulated)' : 'SCHEDULED transit';
  const t = bd.transfers[0];
  const rows = [];
  bd.legs.forEach((lg, i) => {
    rows.push(`<div class="jp-row"><span class="jp-dot" style="--op:${lg.color}"></span><span class="jp-leg">${esc(lg.short)}</span><span class="jp-time">${fmtClock(lg.dep)} <span class="jp-arrow">\u2192</span> ${fmtClock(lg.arr)}</span><span class="jp-ride">${lg.rideMin} min</span></div>`);
    if (bd.transfers[i]) {
      const tr = bd.transfers[i];
      const tight = tr.waitMin < RECOMMENDED_COMFORT_MIN;
      rows.push(`<div class="jp-row jp-xfer"><span class="jp-dot xfer"></span><span class="jp-leg">Transfer · ${esc(tr.station)}${tight ? ' <span class="tight">tight</span>' : ''}</span><span class="jp-time">wait ${tr.waitMin} min</span><span class="jp-ride">min ${tr.bufferMin}</span></div>`);
    }
  });
  const dest = destName || 'destination';
  return `
    <div class="journey-panel">
      <div class="jp-head">Full journey — <span class="jp-sched">${basisLabel}</span></div>
      ${rows.join('')}
      <div class="jp-row jp-walk"><span class="jp-dot walk"></span><span class="jp-leg">Walk to ${esc(dest)}</span><span class="jp-time">${bd.walk > 0 ? bd.walk + ' min' : 'none entered'}</span><span class="jp-ride">your estimate</span></div>
      <div class="jp-sep"></div>
      <div class="jp-row jp-sum"><span class="jp-leg">Depart ${esc(bd.legs[0].origin)}</span><span class="jp-time strong">${fmtClock(bd.departure)}</span></div>
      <div class="jp-row jp-sum"><span class="jp-leg">Reach ${esc(bd.legs[bd.legs.length - 1].dest)} (station)</span><span class="jp-time">${fmtClock(bd.reachStation)}</span></div>
      <div class="jp-row jp-sum"><span class="jp-leg">Arrive ${esc(dest)} (with walk)</span><span class="jp-time strong">${fmtClock(bd.destArrive)}</span></div>
      <div class="jp-row jp-sum"><span class="jp-leg">Class starts</span><span class="jp-time">${fmtClock(bd.targetDate)} · <span class="jp-early">${bd.arriveEarlyMin >= 0 ? bd.arriveEarlyMin + ' min early' : Math.abs(bd.arriveEarlyMin) + ' min LATE'}</span></span></div>
    </div>`;
}

// Data-source status for a leg: 'LIVE' | 'SCHEDULED' | 'MOCK' | 'UNAVAILABLE' | 'LOADING'.
function legStatus(leg, now = new Date()) {
  if (ScheduleService.isLive(leg.serviceId)) {
    const st = ScheduleService.liveState(leg.serviceId);
    if (st.status === 'live') return 'LIVE';
    if (st.status === 'loading') return 'LOADING';
    return 'UNAVAILABLE';
  }
  if (ScheduleService.isScheduled(leg.serviceId)) {
    return ScheduleService.scheduledState(leg.serviceId, now).status === 'scheduled' ? 'SCHEDULED' : 'UNAVAILABLE';
  }
  if (ScheduleService.isDemo(leg.serviceId)) {
    return ScheduleService.scheduledState(leg.serviceId, now).status === 'scheduled' ? 'DEMO' : 'UNAVAILABLE';
  }
  return 'MOCK';
}

// Trigger a live refresh for the active leg if it is live and the cache is
// missing or older than ~25s. Re-renders when fresh data arrives. Debounced.
let _liveRefreshing = {};
function maybeRefreshLive(leg, onDone) {
  if (!leg || !ScheduleService.isLive(leg.serviceId)) return;
  const sid = leg.serviceId;
  const st = ScheduleService.liveState(leg.serviceId);
  const fresh = st.fetchedAt && (Date.now() - st.fetchedAt) < 25000 && st.status === 'live';
  if (fresh || _liveRefreshing[sid]) return;
  _liveRefreshing[sid] = true;
  ScheduleService.refreshLive(sid).finally(() => {
    _liveRefreshing[sid] = false;
    if (typeof onDone === 'function') onDone();
  });
}

// Fire a PostHog event the first time a live-powered countdown renders for a
// given commute+leg (guarded so it doesn't fire on every 1-second tick).
const _capturedLiveViews = new Set();
function capturedLiveView(commuteId, serviceId) {
  const key = commuteId + '|' + serviceId;
  if (_capturedLiveViews.has(key)) return;
  _capturedLiveViews.add(key);
  try {
    if (typeof window !== 'undefined' && window.posthog) {
      window.posthog.capture('viewed_live_countdown', { commute_id: commuteId, service_id: serviceId, source: 'mta_gtfs_realtime' });
    }
  } catch (e) { /* analytics must never break the app */ }
}

// Route label "Origin → Destination" for a commute (uses walk destination if set).
function commuteRouteLabel(c) {
  if (!c.legs || !c.legs.length) return '';
  const first = ScheduleService.describeService(c.legs[0].serviceId);
  const lastSvc = ScheduleService.describeService(c.legs[c.legs.length - 1].serviceId);
  const end = c.destinationLabel || (lastSvc ? lastSvc.destinationName : '');
  return first ? `${esc(first.originName)} \u2192 ${esc(end)}` : '';
}

function modeLabel(c) {
  const m = commuteMode(c);
  if (m === 'arrive_by') return `Arrive by ${esc(c.arrivalGoal || '')}`;
  if (m === 'fixed') return 'Fixed departure';
  return 'Next available';
}

// Build 4 redesign: Calculate journey metrics for all commute modes.
// Returns comprehensive journey information when data is available, or null if
// metrics cannot be safely calculated (shows honest UNAVAILABLE state instead
// of inventing data).
function calculateJourneyMetrics(c, activeLegIndex, now) {
  if (!c || !c.legs || !c.legs.length || activeLegIndex !== 0) {
    // Can only calculate full journey metrics from leg 1
    return null;
  }

  const mode = commuteMode(c);
  const sel = selectLegDepartures(c, 0, now);
  const firstDep = sel.deps && sel.deps[0];
  if (!firstDep) return null;

  // For arrive_by mode, use the existing comprehensive journey breakdown.
  // BUG FIX (Part 1 Validation 2): this previously read `c.walk`, a field
  // that does not exist on any real persisted commute (the actual field,
  // set by the onboarding "Walking time (min)" input, is `walkMinutes`) --
  // so a rider's own validated walking estimate was silently discarded and
  // `journeyBreakdown` always fell back to 0. Fixed to read the real field
  // via the existing commuteWalkMinutes() helper.
  if (mode === 'arrive_by' && sel.plan && sel.plan.feasible) {
    const walkMin = commuteWalkMinutes(c);
    const bd = journeyBreakdown(c, sel.plan, walkMin);
    if (bd) {
      const [firstLeg, secondLeg] = bd.legs;
      const firstTransfer = bd.transfers[0];
      const transferMin = firstTransfer?.waitMin ?? null;
      return {
        mode: 'arrive_by',
        firstDep: bd.departure,
        firstArr: firstLeg.arr,
        secondDep: secondLeg?.dep ?? null,
        secondArr: secondLeg?.arr ?? null,
        transferStation: firstTransfer?.station ?? null,
        transferMin,
        comfortable: transferMin !== null && transferMin >= RECOMMENDED_COMFORT_MIN,
        tight: transferMin !== null && transferMin >= MIN_TRANSFER_BUFFER_MIN && transferMin < RECOMMENDED_COMFORT_MIN,
        finalArr: bd.destArrive,
        totalMin: bd.totalMin,
        transitMin: bd.transitMin,
        legs: bd.legs,
        transfers: bd.transfers,
        breakdown: bd,
        hasFullData: true,
        // Part 1 Validation 2: explicitly distinguish "arrived at the
        // station" from "arrived at your actual destination" -- true
        // whenever no validated/user-provided walking estimate exists
        // (walkMin === 0), so finalArr must never be presented as if it
        // were an office/classroom arrival without onward travel.
        arrivalIsStationOnly: !(walkMin > 0),
        reachStation: bd.reachStation
      };
    }
  }

  // For fixed/next_available multi-leg journeys, calculate if we have the data
  if (c.legs.length >= 2) {
    const leg0Info = ScheduleService.describeService(c.legs[0].serviceId);
    const leg1Info = ScheduleService.describeService(c.legs[1].serviceId);

    // BUG FIX (Phase 3 final data correction, Issue 1): MOCK services never
    // carry an arrival time at all -- ScheduleService.upcomingDepartures()
    // only returns {serviceId, hhmm, when} for plain MOCK services (no
    // dataBasis), with no `.arr` field, by design (hand-entered departure
    // times only). Previously, when firstDep.arr was missing, execution fell
    // all the way through to the SINGLE-LEG fallback at the bottom of this
    // function, which (a) wrongly set singleLeg:true for a commute that
    // actually has 2+ legs -- hiding every leg after the first from the
    // timeline -- and (b) substituted the DEPARTURE time as the "final
    // arrival" (`firstDep.arr || firstDep.when`), rendering an identical
    // departure/arrival time as if it were real data. Fixed: return an
    // explicit, honest "arrival unavailable" result that identifies EVERY
    // real leg (so the full timeline still renders all of them) and names
    // exactly which schedule information is missing, instead of fabricating
    // or hiding data. (Checked BEFORE computing secondDep: without a first-leg
    // arrival there is no valid anchor for a transfer-aware lookup anyway.)
    if (!firstDep.arr) {
      return {
        mode: mode,
        firstDep: firstDep.when,
        firstArr: null,
        finalArr: null,
        totalMin: null,
        hasFullData: false,
        arrivalUnavailable: true,
        arrivalUnavailableReason: `${leg0Info ? esc(leg0Info.operatorShort) : 'This service'}’s MOCK schedule lists departure times only — no published arrival time, so the connection and final arrival can’t be calculated.`,
        legs: c.legs.map(l => ScheduleService.describeService(l.serviceId)),
        arrivalIsStationOnly: true
      };
    }

    // Get second leg departure options. Before the rider has boarded leg 0,
    // selectLegDepartures() intentionally anchors leg 1 on the DEVICE CLOCK
    // (it answers "what would the live countdown show for leg 2 right now",
    // correct for that purpose) -- but that is NOT chronologically valid
    // for a full-journey PREVIEW: it can return a leg-2 departure that is
    // sooner than, and unrelated to, leg 0's actual scheduled arrival
    // (found via real SCHEDULED-data testing: an evening PATH arriving
    // Hoboken 17:19 was paired with an HBLR departing 17:01 -- before the
    // rider could possibly arrive). For this preview we instead anchor leg
    // 1 on leg 0's own scheduled arrival, using the SAME transfer-aware,
    // buffer-respecting lookup already used once the rider HAS boarded, so
    // the result is always a real, chronologically valid chain.
    const [secondDep] = ScheduleService.onwardDepartures(c.legs[1].serviceId, firstDep.arr,
      { minBufferMin: MIN_TRANSFER_BUFFER_MIN, lookaheadDays: 2 });
    if (secondDep?.when) {
      const transferMin = Math.round((secondDep.when - firstDep.arr) / 60000);
      const finalArr = c.legs.length === 2 ? secondDep.arr ?? null : null;
      const totalMin = finalArr ? Math.round((finalArr - firstDep.when) / 60000) : null;

      // Transfer comfort assessment
      const comfortable = transferMin >= RECOMMENDED_COMFORT_MIN;
      const tight = transferMin < RECOMMENDED_COMFORT_MIN && transferMin >= MIN_TRANSFER_BUFFER_MIN;
      
      return {
        mode: mode,
        firstDep: firstDep.when,
        firstArr: firstDep.arr,
        transferStation: leg0Info?.destinationName || 'transfer point',
        secondDep: secondDep.when,
        secondArr: secondDep.arr,
        finalArr: finalArr,
        totalMin: totalMin,
        transferMin: transferMin,
        comfortable: comfortable,
        tight: tight,
        hasFullData: Boolean(finalArr),
        // Part 1 Validation 2: fixed/next_available mode has no walking-time
        // concept at all -- finalArr is always the last leg's STATION
        // arrival, never a destination arrival. Always true here.
        arrivalIsStationOnly: true,
        reachStation: finalArr,
        leg0Info: leg0Info,
        leg1Info: leg1Info
      };
    } else if (firstDep.when && firstDep.arr) {
      // We have first leg timing but not second leg - partial data
      return {
        mode: mode,
        firstDep: firstDep.when,
        firstArr: firstDep.arr,
        transferStation: leg0Info?.destinationName || 'transfer point',
        secondDep: null,
        finalArr: null,
        totalMin: null,
        transferMin: null,
        hasFullData: false,
        leg0Info: leg0Info,
        leg1Info: leg1Info
      };
    }
  }

  // Single-leg journey or insufficient data. No walking-time concept here
  // either -- always a station arrival (Part 1 Validation 2).
  // BUG FIX (Phase 3 final data correction, Issue 1): this fallback is only
  // reachable for a GENUINE single-leg commute now (the 2+-leg branch above
  // always returns on its own). Never substitute the departure time for the
  // final arrival when the arrival is simply unknown (e.g. MOCK data) --
  // report it honestly instead.
  return {
    mode: mode,
    firstDep: firstDep.when,
    firstArr: firstDep.arr,
    finalArr: firstDep.arr || null,
    totalMin: firstDep.arr ? Math.round((firstDep.arr - firstDep.when) / 60000) : null,
    hasFullData: !!firstDep.arr,
    singleLeg: true,
    arrivalIsStationOnly: true,
    reachStation: firstDep.arr || null,
    arrivalUnavailable: !firstDep.arr,
    arrivalUnavailableReason: firstDep.arr ? undefined : 'This service\u2019s schedule lists departure times only \u2014 no published arrival time is available.'
  };
}

// The dashboard is now a compact top bar: one featured journey + menus. The
// featured journey itself is shown by the countdown below.
function renderDashboard() {
  const box = el('dashboard');
  if (mtaTechnicalDemo) {
    box.innerHTML = `<section class="welcome">
      <h2>MTA feed technical demo</h2>
      <p class="welcome-note">This standalone subway example uses the official MTA GTFS-Realtime feed. Your saved commutes are separate.</p>
      <a href="./">Back to LinkWise</a>
    </section>`;
    return;
  }
  const userCommutes = commutes.filter(c => !isDemoCommute(c));
  
  const commute = activeCommute();
  if (commute?.roundTripId === DEMO_ROUND_TRIP_ID) {
    const isReturn = commute === demoRoundTrip[1];
    box.innerHTML = `<p class="demo-note">Demo commute · Simulated train times</p><div class="demo-actions">
      <button class="btn btn-ghost" id="demoDirectionBtn">${isReturn ? 'Show outbound trip' : 'Show return trip'}</button>
      <button class="btn btn-ghost" id="changeCommuteBtn">Change commute</button>
    </div>`;
    el('demoDirectionBtn').addEventListener('click', () => startDemoCommute(isReturn ? 0 : 1));
    el('changeCommuteBtn').addEventListener('click', () => {
      switchTab('commutes');
      el('navCommutesBtn').focus();
    });
    return;
  }

  if (userCommutes.length === 0) {
    box.innerHTML = `
      <section class="welcome">
        <p class="welcome-brand">LinkWise</p>
        <h2>Your NJ–NYC commute, made easier.</h2>
        <p class="welcome-lead">Stop guessing when to leave or whether you'll make your connection. Plan your trains, track your transfer time, and know what to do if you miss one.</p>
        <div class="welcome-actions">
          <button type="button" class="btn btn-primary" id="welcomeSampleBtn" aria-describedby="welcomeDemoHint">
            Try a demo commute
            <span class="welcome-action-hint" id="welcomeDemoHint" aria-hidden="true">See how LinkWise works in seconds</span>
          </button>
          <button type="button" class="btn btn-ghost" id="welcomeCreateBtn" aria-describedby="welcomeCreateHint">
            Create my commute
            <span class="welcome-action-hint" id="welcomeCreateHint" aria-hidden="true">Set up your own NJ–NYC journey</span>
          </button>
        </div>
        <a class="explore-mta-link" href="./?view=mta#explore-mta">Explore live MTA trains</a>
      </section>`;
    el('welcomeCreateBtn').addEventListener('click', beginWelcomeSetup);
    el('welcomeSampleBtn').addEventListener('click', () => startDemoCommute());
    // Show storage warning if unavailable
    if (!checkStorageAvailable()) {
      const warn = document.createElement('div');
      warn.className = 'storage-warning';
      warn.innerHTML = '⚠️ <strong>Private browsing detected.</strong> Your commutes won\'t be saved. Use a standard browser window to keep your schedules.';
      box.insertBefore(warn, box.firstChild);
    }
    return;
  }

  const ambiguous = ambiguousCommutes(new Date());
  if (ambiguous.length >= 2) {
    const names = ambiguous.map(c => esc(c.name)).join(', ');
    box.innerHTML = `<div class="cx-ambiguous-note">Multiple saved commutes match right now (${names}). Showing one below -- open <strong>Commutes</strong> to confirm which is featured.</div>`;
  } else {
    box.innerHTML = '';
  }
}

// ---- Legacy My Commutes drawer -----------------------------------------

function openDrawer() { el('drawer').classList.add('open'); }
function closeDrawer() { el('drawer').classList.remove('open'); }

function activateCommute(id) {
  activeCommuteId = id;
  rememberStartupChoice(id);
  activeLegIndex = 0;
  legBoarded = [];
  closeDrawer();
  renderAll();
}

function openCommutesDrawer() {
  el('drawerTitle').textContent = 'My Commutes';
  renderCommutesDrawer();
  openDrawer();
}

function renderCommutesDrawer() {
  const body = el('drawerBody');
  const list = commutes.filter(c => !isDemoCommute(c));
  const rows = list.map(c => {
    const active = c.id === activeCommuteId;
    const days = (c.recurringDays || []).map(d => DAY_LABELS[d]).join(' ') || 'No days';
    return `
      <div class="cmx ${active ? 'on' : ''}" data-id="${esc(c.id)}">
        <div class="cmx-main" data-view="${esc(c.id)}">
          <div class="cmx-name">${esc(c.name)}${active ? ' <span class="cmx-badge">Featured</span>' : ''}</div>
          <div class="cmx-route">${commuteRouteLabel(c)}</div>
          <div class="cmx-meta">${esc(modeLabel(c))} · ${days}</div>
        </div>
        <div class="cmx-actions">
          <button class="link-btn" data-edit="${esc(c.id)}">Edit</button>
          <button class="link-btn danger" data-del="${esc(c.id)}">Delete</button>
        </div>
        <div class="cmx-confirm" data-confirm="${esc(c.id)}" hidden>
          Delete “${esc(c.name)}”? <button class="link-btn danger" data-delyes="${esc(c.id)}">Yes, delete</button>
          <button class="link-btn" data-delno="${esc(c.id)}">Cancel</button>
        </div>
      </div>`;
  }).join('');
  body.innerHTML = `
    ${rows || '<p class="hint">No saved journeys yet.</p>'}
    <button class="btn" id="drawerAddBtn">+ New commute</button>`;
  body.querySelectorAll('[data-view]').forEach(elm => elm.addEventListener('click', () => activateCommute(elm.getAttribute('data-view'))));
  body.querySelectorAll('[data-edit]').forEach(b => b.addEventListener('click', (e) => {
    e.stopPropagation();
    const cc = commutes.find(x => x.id === b.getAttribute('data-edit'));
    if (cc) { closeDrawer(); openEditCommute(cc); }
  }));
  body.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', (e) => {
    e.stopPropagation();
    const row = body.querySelector(`[data-confirm="${b.getAttribute('data-del')}"]`);
    if (row) row.hidden = false;
  }));
  body.querySelectorAll('[data-delno]').forEach(b => b.addEventListener('click', (e) => {
    e.stopPropagation();
    const row = body.querySelector(`[data-confirm="${b.getAttribute('data-delno')}"]`);
    if (row) row.hidden = true;
  }));
  body.querySelectorAll('[data-delyes]').forEach(b => b.addEventListener('click', (e) => {
    e.stopPropagation();
    deleteCommute(b.getAttribute('data-delyes'));
  }));
  el('drawerAddBtn').addEventListener('click', () => { closeDrawer(); openOnboarding(); });
}

// Remove a saved commute. Non-destructive to other data; the seeded-once guard
// means a deleted sample is NOT re-added on reload.
function deleteCommute(id) {
  commutes = commutes.filter(c => c.id !== id);
  saveCommutes();
  if (activeCommuteId === id) { activeCommuteId = suggestCommuteId(new Date()); activeLegIndex = 0; legBoarded = []; }
  renderCommutesDrawer();
  renderAll();
}

// Group paired journeys for display without changing the saved records.
function roundTripsOf(list) {
  const order = [];
  const groups = {};
  for (const c of list) {
    const key = c.roundTripId || ('__single__' + c.id);
    if (!groups[key]) { groups[key] = []; order.push(key); }
    groups[key].push(c);
  }
  return order.map(key => {
    const members = groups[key];
    const evening = members.find(c => c.tripDirection === 'evening') || null;
    const morning = members.find(c => c.tripDirection === 'morning') || (members.length === 1 && !evening ? members[0] : null);
    const isRealRoundTrip = key.indexOf('__single__') !== 0;
    return {
      roundTripId: isRealRoundTrip ? key : null,
      name: (morning || evening || members[0]).name,
      morning, evening, members
    };
  });
}

// A small, honest icon + label row for the vertical route timeline
// (COMMUTES.png layout). Never invents a station or connection -- every
// label comes straight from ScheduleService.describeService() or the
// rider's own destinationLabel.
const CX_ICONS = {
  origin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path></svg>',
  transit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="5" width="16" height="12" rx="2"></rect><line x1="4" y1="11" x2="20" y2="11"></line><circle cx="8" cy="17" r="1"></circle><circle cx="16" cy="17" r="1"></circle></svg>',
  destination: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="2" width="16" height="20" rx="1"></rect><line x1="9" y1="7" x2="15" y2="7"></line><line x1="9" y1="12" x2="15" y2="12"></line></svg>'
};
function cxRouteRow(kind, text, sub) {
  return `<div class="cx-route-row"><span class="cx-route-icon">${CX_ICONS[kind] || ''}</span><span><span class="cx-route-text">${esc(text)}</span>${sub ? `<br><span class="cx-route-sub">${esc(sub)}</span>` : ''}</span></div>`;
}

// Build the read-only vertical route timeline for ONE direction (morning or
// evening) of a round trip: origin -> each real leg's operator/line -> the
// rider's own destination label. Every row comes directly from already-
// validated ScheduleService data or the rider's own saved destinationLabel --
// never a guessed or invented station/connection.
function routeTimelineHtml(commute) {
  if (!commute || !commute.legs || !commute.legs.length) return '<p class="hint">No route configured yet.</p>';
  const rows = [];
  const first = ScheduleService.describeService(commute.legs[0].serviceId);
  rows.push(cxRouteRow('origin', first ? first.originName : 'Origin'));
  commute.legs.forEach(lg => {
    const info = ScheduleService.describeService(lg.serviceId);
    rows.push(cxRouteRow('transit', info ? `${info.operatorShort} to ${info.destinationName}` : 'Unknown service', info ? info.line : ''));
  });
  const lastInfo = ScheduleService.describeService(commute.legs[commute.legs.length - 1].serviceId);
  const destLabel = commute.destinationLabel || (lastInfo ? lastInfo.destinationName : 'Destination');
  rows.push(cxRouteRow('destination', destLabel));
  return `<div class="cx-route">${rows.join('')}</div>`;
}

// Monday-first day order for display (COMMUTES.png), independent of the
// underlying recurringDays storage (which stays getDay()-indexed, Sun=0, for
// full backward compatibility with every pre-existing saved commute).
const CX_WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];
const CX_WEEK_LABELS = { 1: 'Mon', 2: 'Tue', 3: 'Wed', 4: 'Thu', 5: 'Fri', 6: 'Sat', 0: 'Sun' };

function weeklyPreference(commute) {
  const mode = commuteMode(commute);
  if (mode === 'arrive_by') {
    return commute.arrivalGoal && toMinutes(commute.arrivalGoal) != null
      ? `Arrive by ${fmtClock(hhmmToDate(commute.arrivalGoal))}` : 'Arrival target unset';
  }
  if (mode === 'fixed') {
    const time = commute.legs[0]?.preferredTime;
    return time && toMinutes(time) != null ? `Preferred train ${fmtClock(hhmmToDate(time))}` : 'Next available';
  }
  return commute.departAfter && toMinutes(commute.departAfter) != null
    ? `Leave at or after ${fmtClock(hhmmToDate(commute.departAfter))}` : 'Next available';
}

function weeklyScheduleRowsHtml(trip) {
  const directions = [['Morning', trip.morning], ['Evening', trip.evening]].filter(([, commute]) => commute);
  const groups = [];
  CX_WEEK_ORDER.forEach((day, index) => {
    const active = directions.filter(([, commute]) =>
      !Array.isArray(commute.recurringDays) || !commute.recurringDays.length || commute.recurringDays.includes(day));
    if (!active.length) return;
    const times = active.map(([label, commute]) =>
      directions.length > 1 ? `${label}: ${weeklyPreference(commute)}` : weeklyPreference(commute)).join(' · ');
    const previous = groups.at(-1);
    if (previous?.times === times && previous.last === index - 1) previous.last = index;
    else groups.push({ first: index, last: index, times });
  });
  return groups.map(({ first, last, times }) => {
    const start = CX_WEEK_LABELS[CX_WEEK_ORDER[first]];
    const days = first === last ? start : `${start}–${CX_WEEK_LABELS[CX_WEEK_ORDER[last]]}`;
    return `<div class="cx-week-row"><span class="cx-week-day">${days}</span><span class="cx-week-times">${esc(times)}</span></div>`;
  }).join('');
}

// "HH:MM" -> a Date (today's date, that time) purely for fmtClock()'s 12-hour
// formatting -- never used for any scheduling decision.
function hhmmToDate(hhmm) {
  const m = toMinutes(hhmm);
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  if (m != null) d.setMinutes(m);
  return d;
}

function preferencesRowsHtml(trip) {
  const arriveBy = [['Morning', trip.morning], ['Evening', trip.evening]]
    .filter(([, commute]) => commute && commuteMode(commute) === 'arrive_by');
  const paired = Boolean(trip.morning && trip.evening);
  const bufferRows = arriveBy.map(([label, commute]) => `
    <div class="cx-pref-row"><span class="cx-pref-label">${paired ? label + ' arrive-early' : 'Arrive-early'} buffer</span><span class="cx-pref-value">${commuteArrivalBuffer(commute)} min</span></div>`).join('');
  const walk = commuteWalkMinutes(trip.morning || trip.evening || trip.members[0]);
  const transfer = trip.members.some(commute => commute.legs.length > 1)
    ? `<div class="cx-pref-row"><span class="cx-pref-label">Minimum transfer time</span><span class="cx-pref-value">${MIN_TRANSFER_BUFFER_MIN} min</span></div>` : '';
  return `${bufferRows}${transfer}
    <div class="cx-pref-row"><span class="cx-pref-label">Walking time</span><span class="cx-pref-value">${walk > 0 ? walk + ' min' : 'None entered'}</span></div>`;
}

// Non-demo commutes that are BOTH feasible AND happening today, with board
// times within a short window of each other -- i.e. genuinely ambiguous for
// "which one is relevant right now". Used ONLY to surface an honest heads-up
// on Today (Phase 4 requirement 5); does not change suggestCommuteId()'s
// existing, already-tested selection behavior.
const AMBIGUOUS_WINDOW_MIN = 20;
function ambiguousCommutes(now) {
  const list = commutes.filter(c => !isDemoCommute(c) && c.legs && c.legs.length);
  const todays = list
    .map(c => ({ c, plan: commutePlan(c, now) }))
    .filter(x => x.plan.feasible && x.plan.isToday && x.plan.board);
  if (todays.length < 2) return [];
  todays.sort((a, b) => a.plan.board - b.plan.board);
  const first = todays[0];
  return todays
    .filter(x => Math.abs(x.plan.board.getTime() - first.plan.board.getTime()) / 60000 <= AMBIGUOUS_WINDOW_MIN)
    .map(x => x.c);
}

function renderCommutesScreen() {
  const box = el('commutesScreen');
  if (!box) return;
  const list = commutes.filter(c => !isDemoCommute(c));

  if (!list.length) {
    box.innerHTML = `
      <div class="cx-empty">
        <h2>Set up your commute</h2>
        <p>Save your route and weekly schedule once -- Today and Ask will use it automatically.</p>
        <button class="btn" id="cxAddBtn">+ Add a commute</button>
        <button class="btn btn-ghost" id="cxSampleBtn" style="margin-top:10px;">Try a demo commute</button>
      </div>`;
    el('cxAddBtn').addEventListener('click', () => openRoundTripSetup(null));
    el('cxSampleBtn').addEventListener('click', () => startDemoCommute());
    return;
  }

  const trips = roundTripsOf(list);
  const cards = trips.map(trip => {
    const featured = trip.members.some(m => m.id === activeCommuteId);
    const routeSource = trip.morning || trip.evening;
    return `
      <div class="cx-card" data-trip="${esc(trip.roundTripId || trip.members[0].id)}">
        <div class="cx-section-label" style="display:flex;align-items:center;justify-content:space-between;margin-top:0;">
          <span class="cx-name">${esc(trip.name)}</span>
          ${featured ? '<span class="cx-featured-badge">Default</span>' : ''}
        </div>
        ${routeTimelineHtml(routeSource)}
        <div class="cx-section-label">Weekly schedule</div>
        ${weeklyScheduleRowsHtml(trip)}
        <div class="cx-section-label">Preferences</div>
        ${preferencesRowsHtml(trip)}
        <div class="cx-actions">
          <button class="link-btn" data-edit-trip="${esc(trip.roundTripId || trip.members[0].id)}">Edit</button>
          ${!featured ? `<button class="link-btn" data-default-trip="${esc(trip.roundTripId || trip.members[0].id)}">Set as default</button>` : ''}
          <button class="link-btn danger" data-del-trip="${esc(trip.roundTripId || trip.members[0].id)}">Delete</button>
        </div>
        <div class="cx-confirm" data-confirm-trip="${esc(trip.roundTripId || trip.members[0].id)}" hidden>
          Delete “${esc(trip.name)}”? <button class="link-btn danger" data-delyes-trip="${esc(trip.roundTripId || trip.members[0].id)}">Yes, delete</button>
          <button class="link-btn" data-delno-trip="${esc(trip.roundTripId || trip.members[0].id)}">Cancel</button>
        </div>
      </div>`;
  }).join('<div style="height:14px"></div>');

  box.innerHTML = `
    ${cards}
    <div class="cx-actions" style="margin-top:16px;flex-direction:column;">
      <button class="btn" id="cxAddBtn">+ Add a commute</button>
      <button class="btn btn-ghost" id="cxSampleBtn">Try a demo commute</button>
    </div>`;

  el('cxAddBtn').addEventListener('click', () => openRoundTripSetup(null));
  el('cxSampleBtn').addEventListener('click', () => startDemoCommute());

  box.querySelectorAll('[data-edit-trip]').forEach(b => b.addEventListener('click', () => {
    const key = b.getAttribute('data-edit-trip');
    const trip = trips.find(t => (t.roundTripId || t.members[0].id) === key);
    if (trip) openRoundTripSetup(trip);
  }));
  box.querySelectorAll('[data-default-trip]').forEach(b => b.addEventListener('click', () => {
    const key = b.getAttribute('data-default-trip');
    const trip = trips.find(t => (t.roundTripId || t.members[0].id) === key);
    if (trip) {
      const pick = trip.morning || trip.evening || trip.members[0];
      activateCommute(pick.id);
      renderCommutesScreen();
    }
  }));
  box.querySelectorAll('[data-del-trip]').forEach(b => b.addEventListener('click', (e) => {
    e.stopPropagation();
    const row = box.querySelector(`[data-confirm-trip="${b.getAttribute('data-del-trip')}"]`);
    if (row) row.hidden = false;
  }));
  box.querySelectorAll('[data-delno-trip]').forEach(b => b.addEventListener('click', () => {
    const row = box.querySelector(`[data-confirm-trip="${b.getAttribute('data-delno-trip')}"]`);
    if (row) row.hidden = true;
  }));
  box.querySelectorAll('[data-delyes-trip]').forEach(b => b.addEventListener('click', () => {
    const key = b.getAttribute('data-delyes-trip');
    const trip = trips.find(t => (t.roundTripId || t.members[0].id) === key);
    if (trip) deleteRoundTrip(trip);
  }));
}

// Delete every member commute of a round trip (both morning and evening, if
// both exist) in one confirmed action -- never a silent/partial delete.
function deleteRoundTrip(trip) {
  const ids = trip.members.map(m => m.id);
  const previousCommutes = commutes;
  commutes = commutes.filter(c => !ids.includes(c.id));
  if (!saveCommutes()) { commutes = previousCommutes; return; }
  if (ids.includes(activeCommuteId)) { activeCommuteId = suggestCommuteId(new Date()); activeLegIndex = 0; legBoarded = []; }
  renderCommutesScreen();
  renderAll();
}

// Edit-or-open-for-this-commute entry point used by the Today card's
// "Edit journey" link, so there is only ONE commute-editing surface in the
// app (Phase 4 requirement 6).
function editCommuteViaCommutesScreen(c) {
  switchTab('commutes');
  const trips = roundTripsOf(commutes.filter(x => !isDemoCommute(x)));
  const trip = trips.find(t => t.members.some(m => m.id === c.id));
  openRoundTripSetup(trip || null);
}

// Draft held while the round-trip setup sheet is open. Reuses the EXISTING
// #sheet/#sheetBody DOM (previously driven by the legacy single-leg
// onboarding below) -- one physical edit surface, repurposed.
let tripDraft = null;

function blankLeg() { return { serviceId: ScheduleService.services[0].id, preferredTime: 'next' }; }

function openRoundTripSetup(trip, opts) {
  opts = opts || {};
  if (opts.sample) {
    tripDraft = {
      _roundTripId: null, _existingMembers: [],
      name: 'Sample round trip',
      destinationLabel: 'Destination',
      recurringDays: [1, 2, 3, 4, 5],
      arrivalGoal: '09:00', departAfter: '17:00', arrivalBuffer: 10, walkMinutes: 0,
      morningLegs: [
        { serviceId: 'hblr_port_imperial_to_hblr_hoboken', preferredTime: 'next' },
        { serviceId: 'path_hoboken_to_path_33rd', preferredTime: 'next' }
      ],
      eveningLegs: []
    };
  } else if (trip) {
    const { morning, evening } = trip;
    const primary = morning || evening;
    const arrivalSettings = [morning, evening].find(commute => commute && commuteMode(commute) === 'arrive_by') || primary;
    tripDraft = {
      _roundTripId: trip.roundTripId,
      _existingMembers: trip.members.slice(),
      _morning: morning,
      _evening: evening,
      name: trip.roundTripId ? (trip.name || '').replace(/\s*\u00b7\s*(Morning|Evening)$/i, '') : trip.name || '',
      destinationLabel: primary.destinationLabel || '',
      recurringDays: primary.recurringDays?.length ? primary.recurringDays.slice() : CX_WEEK_ORDER.slice(),
      arrivalGoal: (morning && morning.arrivalGoal) || '09:00',
      departAfter: evening ? evening.departAfter || '' : '17:00',
      morningDepartAfter: (morning && morning.departAfter) || '',
      eveningArrivalGoal: (evening && evening.arrivalGoal) || '09:00',
      arrivalBuffer: commuteArrivalBuffer(arrivalSettings),
      walkMinutes: commuteWalkMinutes(primary),
      morningLegs: morning ? morning.legs.map(l => ({ ...l })) : [],
      eveningLegs: evening ? evening.legs.map(l => ({ ...l })) : [],
      morningMode: morning ? commuteMode(morning) : 'arrive_by',
      eveningMode: evening ? commuteMode(evening) : 'next_available'
    };
    tripDraft._initial = { ...tripDraft, recurringDays: tripDraft.recurringDays.slice() };
  } else {
    tripDraft = {
      _roundTripId: null, _existingMembers: [],
      name: '', destinationLabel: '',
      recurringDays: [1, 2, 3, 4, 5],
      arrivalGoal: '09:00', departAfter: '17:00', arrivalBuffer: 10, walkMinutes: 0,
      morningLegs: [blankLeg()], eveningLegs: []
    };
  }
  renderRoundTripSetup();
  el('sheet').classList.add('open');
}

function closeRoundTripSetup() {
  el('sheet').classList.remove('open');
  tripDraft = null;
  if (readStartupChoice() === 'create') rememberStartupChoice(null);
}

function tripModePicker(group, mode) {
  return `<label class="fld"><span class="fld-k">Planning mode</span>
    <select data-trip-mode="${group}">
      <option value="arrive_by" ${mode === 'arrive_by' ? 'selected' : ''}>Arrive by a target time</option>
      <option value="fixed" ${mode === 'fixed' ? 'selected' : ''}>Fixed departure train</option>
      <option value="next_available" ${mode === 'next_available' ? 'selected' : ''}>Next available</option>
    </select></label>`;
}

function legRowHtml(leg, i, group, mode) {
  const preferred = leg.preferredTime || 'next';
  const service = ScheduleService.service(leg.serviceId);
  const unavailableService = !service
    ? `<option value="${esc(leg.serviceId)}" selected>Saved service unavailable</option>` : '';
  const times = mode === 'fixed' ? departureTimeOptions(leg.serviceId, preferred, tripDraft.recurringDays) : '';
  const savedTime = preferred !== 'next' && !times.includes(`value="${esc(preferred)}"`)
    ? `<option value="${esc(preferred)}" selected>${esc(preferred)} (saved preference)</option>` : '';
  return `
    <div class="leg-edit" data-leg="${i}" data-group="${group}">
      <div class="leg-edit-head">
        <span>Leg ${i + 1}</span>
        <button type="button" class="link-btn danger" data-remove-leg="${i}" data-group="${group}">Remove</button>
      </div>
      <label class="fld">
        <span class="fld-k">Service</span>
        <select data-field="serviceId" data-leg="${i}" data-group="${group}">${unavailableService}${serviceOptions(service?.id)}</select>
      </label>
      ${mode === 'fixed' ? `<label class="fld">
        <span class="fld-k">Preferred departure</span>
        <select data-field="preferredTime" data-leg="${i}" data-group="${group}">
          <option value="next" ${preferred === 'next' ? 'selected' : ''}>Next available</option>
          ${times}${savedTime}
        </select>
      </label>` : ''}
    </div>`;
}

function renderRoundTripSetup() {
  const body = el('sheetBody');
  const title = document.getElementById('sheetTitle');
  if (title) title.textContent = tripDraft._roundTripId || (tripDraft._existingMembers && tripDraft._existingMembers.length) ? 'Edit commute' : 'New commute';

  const dayToggles = CX_WEEK_ORDER.map(dayNum =>
    `<button type="button" class="day-toggle ${tripDraft.recurringDays.includes(dayNum) ? 'on' : ''}" data-day="${dayNum}">${CX_WEEK_LABELS[dayNum]}</button>`
  ).join('');

  const morningMode = tripDraft.morningMode || 'arrive_by';
  const eveningMode = tripDraft.eveningMode || 'next_available';
  const morningRows = tripDraft.morningLegs.map((l, i) => legRowHtml(l, i, 'morning', morningMode)).join('');
  const eveningRows = tripDraft.eveningLegs.map((l, i) => legRowHtml(l, i, 'evening', eveningMode)).join('');

  body.innerHTML = `
    <label class="fld">
      <span class="fld-k">Commute name</span>
      <input id="tdName" type="text" placeholder="e.g. Home to work" value="${esc(tripDraft.name)}" />
    </label>
    <label class="fld">
      <span class="fld-k">Destination label (optional)</span>
      <input id="tdDest" type="text" placeholder="e.g. Work" value="${esc(tripDraft.destinationLabel)}" />
    </label>

    <div class="fld">
      <span class="fld-k">Repeats on</span>
      <div class="day-row">${dayToggles}</div>
      <p class="fld-hint">Tuesday is this build’s fully validated timetable-backed reference day. Other weekdays may be saved, but may not have complete schedule-backed recommendations yet.</p>
    </div>

    <div class="cx-legset-label">Morning route</div>
    ${tripDraft._morning ? tripModePicker('morning', morningMode) : ''}
    <div class="legs-edit" id="tdMorningLegs">${morningRows || '<p class="hint">No morning route yet.</p>'}</div>
    <button type="button" class="btn btn-ghost" id="tdAddMorningLeg">+ Add morning leg</button>
    ${tripDraft.morningLegs.length && morningMode === 'arrive_by' ? `<label class="fld" style="margin-top:10px;">
      <span class="fld-k">Desired morning arrival time</span>
      <input id="tdArrivalGoal" type="time" value="${esc(tripDraft.arrivalGoal || '09:00')}" />
    </label>` : ''}

    ${tripDraft.morningLegs.length && morningMode === 'next_available' ? `<label class="fld">
      <span class="fld-k">Leave after (optional)</span>
      <input id="tdMorningDepartAfter" type="time" value="${esc(tripDraft.morningDepartAfter)}" />
    </label>` : ''}
    <div class="cx-legset-label">Evening route</div>
    ${tripDraft._evening ? tripModePicker('evening', eveningMode) : ''}
    <div class="legs-edit" id="tdEveningLegs">${eveningRows || '<p class="hint">No evening route yet.</p>'}</div>
    <button type="button" class="btn btn-ghost" id="tdAddEveningLeg">+ Add evening leg</button>
    ${tripDraft.eveningLegs.length && eveningMode !== 'fixed' ? `<label class="fld" style="margin-top:10px;">
      <span class="fld-k">${eveningMode === 'arrive_by' ? 'Desired evening arrival time' : 'Earliest evening departure (optional)'}</span>
      <input id="tdDepartAfter" type="time" value="${esc(eveningMode === 'arrive_by' ? tripDraft.eveningArrivalGoal : tripDraft.departAfter)}" />
    </label>` : ''}

    <div class="cx-section-label">Preferences</div>
    <div class="fld fld-inline">
      ${(morningMode === 'arrive_by' && tripDraft.morningLegs.length) || (eveningMode === 'arrive_by' && tripDraft.eveningLegs.length) ? `
        <label class="fld-sub"><span class="fld-k">Arrive-early buffer (min)</span><input id="tdBuffer" type="number" min="0" max="120" value="${Number(tripDraft.arrivalBuffer)}" aria-describedby="tdBufferHint" /></label>` : ''}
      <label class="fld-sub"><span class="fld-k">Walking time (min)</span><input id="tdWalk" type="number" min="0" max="120" value="${Number(tripDraft.walkMinutes)}" /></label>
    </div>
    <p class="fld-hint" id="tdBufferHint">The arrive-early buffer applies to arrive-by targets. Use 0 for no extra time. Leave-after sets the earliest departure. Connections need at least ${MIN_TRANSFER_BUFFER_MIN} minutes between trains.</p>
    <p class="fld-hint">Walking time is your own estimate from the final station to your destination -- <strong>0 means none entered</strong>, not that no walk is needed. Never fabricated.</p>

    <div class="sheet-actions">
      <button type="button" class="btn" id="tdSaveBtn">Save commute</button>
      <button type="button" class="btn btn-ghost" id="tdCancelBtn">Cancel</button>
    </div>`;

  el('tdName').addEventListener('input', e => { tripDraft.name = e.target.value; });
  el('tdDest').addEventListener('input', e => { tripDraft.destinationLabel = e.target.value; });
  document.getElementById('tdArrivalGoal')?.addEventListener('input', e => { tripDraft.arrivalGoal = e.target.value; });
  document.getElementById('tdDepartAfter')?.addEventListener('input', e => {
    tripDraft[eveningMode === 'arrive_by' ? 'eveningArrivalGoal' : 'departAfter'] = e.target.value;
  });
  const morningDepart = document.getElementById('tdMorningDepartAfter');
  if (morningDepart) morningDepart.addEventListener('input', e => { tripDraft.morningDepartAfter = e.target.value; });

  body.querySelectorAll('[data-trip-mode]').forEach(sel => {
    sel.addEventListener('change', e => {
      tripDraft[sel.getAttribute('data-trip-mode') + 'Mode'] = e.target.value;
      renderRoundTripSetup();
    });
  });
  const bufEl = document.getElementById('tdBuffer');
  if (bufEl) bufEl.addEventListener('input', e => { const v = parseInt(e.target.value, 10); tripDraft.arrivalBuffer = Number.isFinite(v) ? v : 0; });
  const walkEl = document.getElementById('tdWalk');
  if (walkEl) walkEl.addEventListener('input', e => { const v = parseInt(e.target.value, 10); tripDraft.walkMinutes = Number.isFinite(v) ? v : 0; });

  body.querySelectorAll('[data-day]').forEach(btn => {
    btn.addEventListener('click', () => {
      const d = +btn.getAttribute('data-day');
      const idx = tripDraft.recurringDays.indexOf(d);
      if (idx >= 0) tripDraft.recurringDays.splice(idx, 1); else tripDraft.recurringDays.push(d);
      tripDraft.recurringDays.sort();
      renderRoundTripSetup();
    });
  });

  body.querySelectorAll('select[data-field]').forEach(sel => {
    sel.addEventListener('change', e => {
      const i = +sel.getAttribute('data-leg');
      const group = sel.getAttribute('data-group');
      const arr = group === 'morning' ? tripDraft.morningLegs : tripDraft.eveningLegs;
      const field = sel.getAttribute('data-field');
      if (field === 'preferredTime') {
        arr[i].preferredTime = e.target.value;
      } else {
        arr[i].serviceId = e.target.value;
        renderRoundTripSetup();
      }
    });
  });
  body.querySelectorAll('[data-remove-leg]').forEach(btn => {
    btn.addEventListener('click', () => {
      const group = btn.getAttribute('data-group');
      const arr = group === 'morning' ? tripDraft.morningLegs : tripDraft.eveningLegs;
      arr.splice(+btn.getAttribute('data-remove-leg'), 1);
      renderRoundTripSetup();
    });
  });
  const addMorning = document.getElementById('tdAddMorningLeg');
  if (addMorning) addMorning.addEventListener('click', () => { tripDraft.morningLegs.push(blankLeg()); renderRoundTripSetup(); });
  const addEvening = document.getElementById('tdAddEveningLeg');
  if (addEvening) addEvening.addEventListener('click', () => { tripDraft.eveningLegs.push(blankLeg()); renderRoundTripSetup(); });

  el('tdSaveBtn').addEventListener('click', saveRoundTripSetup);
  el('tdCancelBtn').addEventListener('click', closeRoundTripSetup);
}

// Update only the records in this draft. The initial values let a shared
// field update both directions when edited while preserving direction-specific
// preferences on unrelated saves.
function saveRoundTripSetup() {
  const { _initial: initial, morningLegs, eveningLegs } = tripDraft;
  const paired = morningLegs.length > 0 && eveningLegs.length > 0;
  if (!morningLegs.length && !eveningLegs.length) { closeRoundTripSetup(); return; }

  const roundTripId = paired ? (tripDraft._roundTripId || randId('trip_')) : undefined;
  const name = tripDraft.name.trim() || 'My commute';
  const days = [...tripDraft.recurringDays].sort();
  const daysChanged = !initial || days.join(',') !== [...initial.recurringDays].sort().join(',');
  const makeMember = (direction, existing, legs, mode, goalKey, floorKey) => {
    const member = { ...existing, id: existing?.id || randId('cmt_'), legs };
    if (!existing || tripDraft.name !== initial.name || paired !== Boolean(tripDraft._roundTripId)) {
      member.name = paired ? `${name} · ${direction === 'morning' ? 'Morning' : 'Evening'}` : name;
    }
    if (paired) {
      member.roundTripId = roundTripId;
      member.tripDirection = direction;
    } else if (tripDraft._roundTripId) {
      delete member.roundTripId;
      member.tripDirection = direction;
    } else if (!existing && direction === 'evening') {
      member.tripDirection = direction;
    }
    if (!existing || mode !== initial[direction + 'Mode']) member.scheduleMode = mode;
    if (!existing || daysChanged) member.recurringDays = days.slice();
    for (const key of ['arrivalBuffer', 'walkMinutes']) {
      if (!existing || tripDraft[key] !== initial[key]) member[key] = tripDraft[key];
    }
    if ((!existing && direction === 'morning') || (existing && tripDraft.destinationLabel !== initial.destinationLabel && existing === (tripDraft._morning || tripDraft._evening))) {
      member.destinationLabel = tripDraft.destinationLabel.trim() || undefined;
    }
    if (mode === 'arrive_by' && (!existing || tripDraft[goalKey] !== initial[goalKey] || (mode !== initial[direction + 'Mode'] && !existing.arrivalGoal))) {
      member.arrivalGoal = tripDraft[goalKey] || '09:00';
    }
    if (mode === 'next_available' && (!existing || tripDraft[floorKey] !== initial[floorKey])) {
      member.departAfter = tripDraft[floorKey] || undefined;
    }
    return member;
  };

  const newMembers = [];
  if (morningLegs.length) {
    newMembers.push(makeMember('morning', tripDraft._morning, morningLegs, tripDraft.morningMode || 'arrive_by', 'arrivalGoal', 'morningDepartAfter'));
  }
  if (eveningLegs.length) {
    newMembers.push(makeMember('evening', tripDraft._evening, eveningLegs, tripDraft.eveningMode || 'next_available', 'eveningArrivalGoal', 'departAfter'));
  }

  // Remove OLD member commutes of this trip that are no longer produced
  // (e.g. the rider deleted the evening route entirely) -- scoped ONLY to
  // this trip's own previous members, never any other saved commute.
  const oldIds = (tripDraft._existingMembers || []).map(m => m.id);
  const newIds = newMembers.map(m => m.id);
  const previousCommutes = commutes;
  commutes = commutes.filter(c => !oldIds.includes(c.id) || newIds.includes(c.id));
  newMembers.forEach(m => {
    const idx = commutes.findIndex(x => x.id === m.id);
    if (idx >= 0) commutes[idx] = m; else commutes.push(m);
  });
  if (!saveCommutes()) { commutes = previousCommutes; return; }

  if (!activeCommuteId || !commutes.some(c => c.id === activeCommuteId)) {
    activeCommuteId = newMembers[0] ? newMembers[0].id : suggestCommuteId(new Date());
    rememberStartupChoice(activeCommuteId);
    activeLegIndex = 0; legBoarded = [];
  }
  closeRoundTripSetup();
  renderCommutesScreen();
  renderAll();
  // First-run completion: once a real commute is saved, move the rider to
  // Today to see it in action (Phase 4 requirement 7).
  if (activeTab === 'commutes' && commutes.filter(c => !isDemoCommute(c)).length === newMembers.length) {
    switchTab('today');
  }
}

// Honest data-source badge for a single leg: LIVE / SCHEDULED / DEMO / MOCK.
// Extracted so the SAME logic drives the main leg's badge and the "Ride home"
// section's badge -- one source of truth for what counts as verified data
// (Phase 3 Today-screen redesign; no change to the underlying classification).
function sourceBadge(leg) {
  if (!leg) return { key: 'mock', pill: '<span class="cd-status mock">MOCK</span>', note: 'Illustrative MOCK departure data — not live or verified schedule information.' };
  const isLive = ScheduleService.isLive(leg.serviceId);
  const isScheduled = ScheduleService.isScheduled(leg.serviceId);
  const isDemo = ScheduleService.isDemo(leg.serviceId);
  if (isLive) {
    return {
      key: 'live',
      pill: '<span class="cd-status live">\u25cf LIVE</span>',
      note: 'LIVE data from the official MTA GTFS-Realtime feed (public, no API key). Not affiliated with the MTA.'
    };
  }
  if (isScheduled) {
    const meta = ScheduleService.scheduledMeta(leg.serviceId) || {};
    return {
      key: 'scheduled',
      pill: '<span class="cd-status scheduled">SCHEDULED</span>',
      note: 'SCHEDULED published timetable' + (meta.source ? ' (' + esc(meta.source) + ')' : '') +
        ' — a scheduled departure time, not live vehicle tracking.'
    };
  }
  if (isDemo) {
    return {
      key: 'demo',
      pill: '<span class="cd-status demo">DEMO</span>',
      note: 'Simulated data for demonstration — not real PATH / NJ TRANSIT schedules or live data.'
    };
  }
  return {
    key: 'mock',
    pill: '<span class="cd-status mock">MOCK</span>',
    note: 'Illustrative MOCK departure data — not live or verified schedule information.'
  };
}

// Find a saved, non-demo commute that is the structural REVERSE of `c` -- i.e.
// its first leg originates where `c` ends, and it ends where `c` began. This
// is how "Ride home" is discovered: never by name/keyword guessing (which
// could be wrong or encode personal assumptions), only by matching real
// station data already in ScheduleService. Returns null (section omitted,
// no placeholder) when no such commute is saved.
//
// BUG FIX (Phase 3 final data correction, Issue 2): a structural reverse-
// route match alone isn't enough -- it previously ignored BOTH recurrence/
// service date (a Monday-only reverse commute could be "found" and shown on
// a Tuesday) AND direction-of-day (the LATER, inbound/return leg was being
// offered as "Ride home" even when the rider was ALREADY viewing that later
// leg, which would then incorrectly point back at the earlier, outbound
// leg). Now requires:
//   1. the candidate is feasible AND actually runs TODAY (commutePlan
//      isToday) -- never a stale day's service;
//   2. the candidate's own scheduled board time is LATER in the day than the
//      active commute's -- i.e. only the earlier (outbound) leg ever offers
//      a "way home" pointing to the later (inbound) leg, never the reverse.
function findReturnCommute(c, now) {
  if (!c || !c.legs || !c.legs.length) return null;
  const firstActive = ScheduleService.describeService(c.legs[0].serviceId);
  const lastActive = ScheduleService.describeService(c.legs[c.legs.length - 1].serviceId);
  if (!firstActive || !lastActive) return null;
  const activePlan = commutePlan(c, now);
  if (!activePlan.feasible) return null;
  const candidates = commutes.filter(x => !isDemoCommute(x) && x.id !== c.id && x.legs && x.legs.length);
  for (const cand of candidates) {
    const firstCand = ScheduleService.describeService(cand.legs[0].serviceId);
    const lastCand = ScheduleService.describeService(cand.legs[cand.legs.length - 1].serviceId);
    if (!firstCand || !lastCand) continue;
    const isReverseRoute = firstCand.originName === lastActive.destinationName && lastCand.destinationName === firstActive.originName;
    if (!isReverseRoute) continue;
    const candPlan = commutePlan(cand, now);
    if (!candPlan.feasible || !candPlan.isToday) continue; // must run TODAY, never a stale/other-day service
    if (candPlan.board.getTime() <= activePlan.board.getTime()) continue; // must be the LATER, inbound leg
    return cand;
  }
  return null;
}

// "Ride home" card section -- ONLY rendered when a real, structurally-reverse
// saved commute exists (Phase 3 confirmed decision #2). Uses the same
// selectLegDepartures() seam as the main countdown; never invents a return
// journey. If the return commute exists but has no feasible departure right
// now, shows an honest UNAVAILABLE line instead of omitting silently, so the
// rider knows a return commute IS saved but isn't computable at this moment.
function rideHomeHtml(c, now) {
  const ret = findReturnCommute(c, now);
  if (!ret) return ''; // no appropriate saved return commute -- omit entirely, no placeholder
  const sel = selectLegDepartures(ret, 0, now);
  const dep = sel.deps && sel.deps[0];
  const info = ScheduleService.describeService(ret.legs[0].serviceId);
  if (!dep) {
    const reason = (sel.plan && sel.plan.reason) || 'no feasible departure found';
    return `
      <div class="tc-ridehome">
        <div class="tc-ridehome-label">Ride home · ${esc(ret.name)}</div>
        <div class="tc-ridehome-status"><span class="cd-status unavailable">UNAVAILABLE</span></div>
        <p class="cd-note">${esc(reason)}. No return time is shown rather than guessing.</p>
      </div>`;
  }
  const badge = sourceBadge(ret.legs[0]);
  return `
    <div class="tc-ridehome">
      <div class="tc-ridehome-label">Ride home · ${esc(ret.name)}</div>
      <div class="tc-ridehome-row">
        <span class="tc-ridehome-time">${fmtClock(dep.when)}</span>
        <span class="tc-ridehome-op">${info ? esc(info.operatorShort) : ''}</span>
        ${badge.pill}
      </div>
    </div>`;
}

// One row of the always-visible journey timeline (a single transit leg).
function timelineLegRow(lg) {
  const timeHtml = lg.dep
    ? `${fmtClock(lg.dep)}${lg.arr ? ' <span class="jp-arrow">\u2192</span> ' + fmtClock(lg.arr) : ''}`
    : '—';
  return `<div class="jp-row"><span class="jp-dot" style="--op:${lg.color}"></span><span class="jp-leg">${esc(lg.short)} · ${esc(lg.origin)} \u2192 ${esc(lg.dest)}</span><span class="jp-time">${timeHtml}</span></div>`;
}
// One row for a transfer between two legs, with its validated buffer.
function timelineTransferRow(tr) {
  if (!tr || tr.waitMin == null || !Number.isFinite(tr.waitMin)) {
    return `<div class="jp-row jp-xfer"><span class="jp-dot xfer"></span><span class="jp-leg">Transfer${tr && tr.station ? ' · ' + esc(tr.station) : ''}</span><span class="jp-time">timing not available</span></div>`;
  }
  const tight = tr.waitMin < RECOMMENDED_COMFORT_MIN;
  return `<div class="jp-row jp-xfer"><span class="jp-dot xfer"></span><span class="jp-leg">Transfer · ${esc(tr.station || 'transfer point')}${tight ? ' <span class="tight">tight</span>' : ''}</span><span class="jp-time">${tr.waitMin} min</span><span class="jp-ride">min ${tr.bufferMin}</span></div>`;
}
// Final walking leg -- ONLY meaningful in arrive_by mode, and only ever shows
// the rider's OWN saved estimate (never an invented duration; 0/none entered
// is shown honestly, per Part 1 Validation 2).
function timelineWalkRow(walk, destLabel) {
  return `<div class="jp-row jp-walk"><span class="jp-dot walk"></span><span class="jp-leg">Walk to ${esc(destLabel || 'destination')}</span><span class="jp-time">${walk > 0 ? walk + ' min' : 'none entered'}</span></div>`;
}

// Build the always-visible, full ordered journey timeline (Phase 3 item D/E)
// strictly from data calculateJourneyMetrics() already computed -- never a
// second, independent timetable lookup, so the timeline can never disagree
// with the summary numbers shown above it.
function buildTimelineHtml(c, metrics, destLabel) {
  if (!metrics) return '';
  const rows = [];
  if (metrics.breakdown) {
    // arrive_by, full feasible plan -- reuse the already-computed breakdown.
    const bd = metrics.breakdown;
    bd.legs.forEach((lg, i) => {
      rows.push(timelineLegRow(lg));
      if (bd.transfers[i]) rows.push(timelineTransferRow(bd.transfers[i]));
    });
    rows.push(timelineWalkRow(bd.walk, destLabel));
  } else if (metrics.arrivalUnavailable && Array.isArray(metrics.legs)) {
    // BUG FIX (Phase 3 final data correction, Issue 1): render EVERY real
    // leg in the saved journey, even though arrival/transfer timing can't be
    // computed -- never collapse a multi-leg commute down to just its first
    // leg because a later leg's arrival time happens to be unknown.
    metrics.legs.forEach((info, i) => {
      if (!info) return;
      rows.push(timelineLegRow({ short: info.operatorShort, color: info.operatorColor, origin: info.originName, dest: info.destinationName, dep: (i === 0 ? metrics.firstDep : null), arr: null }));
      if (i < metrics.legs.length - 1) rows.push(timelineTransferRow({ station: info.destinationName }));
    });
  } else if (metrics.hasFullData && metrics.leg0Info && metrics.leg1Info) {
    // fixed / next_available, two legs, full chronologically-valid chain.
    rows.push(timelineLegRow({ short: metrics.leg0Info.operatorShort, color: metrics.leg0Info.operatorColor, origin: metrics.leg0Info.originName, dest: metrics.leg0Info.destinationName, dep: metrics.firstDep, arr: metrics.firstArr }));
    rows.push(timelineTransferRow({ station: metrics.transferStation, waitMin: metrics.transferMin, bufferMin: MIN_TRANSFER_BUFFER_MIN }));
    rows.push(timelineLegRow({ short: metrics.leg1Info.operatorShort, color: metrics.leg1Info.operatorColor, origin: metrics.leg1Info.originName, dest: metrics.leg1Info.destinationName, dep: metrics.secondDep, arr: metrics.secondArr }));
  } else if (metrics.leg0Info) {
    // Partial data: only the first leg's timing is known.
    rows.push(timelineLegRow({ short: metrics.leg0Info.operatorShort, color: metrics.leg0Info.operatorColor, origin: metrics.leg0Info.originName, dest: metrics.leg0Info.destinationName, dep: metrics.firstDep, arr: metrics.firstArr }));
    rows.push(`<div class="jp-row jp-xfer"><span class="jp-dot xfer"></span><span class="jp-leg">Onward connection timing not available</span></div>`);
  } else if (metrics.singleLeg && c.legs[0]) {
    const info = ScheduleService.describeService(c.legs[0].serviceId);
    if (info) rows.push(timelineLegRow({ short: info.operatorShort, color: info.operatorColor, origin: info.originName, dest: info.destinationName, dep: metrics.firstDep, arr: metrics.firstArr }));
  }
  if (!rows.length) return '';
  return `<div class="journey-panel tc-timeline"><div class="jp-head">Journey timeline</div>${rows.join('')}</div>`;
}

// The prominent (but not dominant-countdown) "when do I arrive" line. Clearly
// distinguishes a verified final-destination arrival (walk time included, so
// "N min to spare" is honest against the rider's own arrival goal) from a
// station-only arrival (no walking estimate / no arrival-goal concept in this
// mode) -- Phase 3 confirmed decision #6. Never fabricates a deadline.
function arrivalSummaryHtml(metrics) {
  if (!metrics) return '';
  // BUG FIX (Phase 3 final data correction, Issue 1): when the required
  // arrival data simply doesn't exist (e.g. MOCK departures-only schedules),
  // say so explicitly and name what's missing -- never silently show
  // nothing (which could look like a bug) and never substitute another time.
  if (metrics.arrivalUnavailable) {
    return `<div class="tc-arrival tc-arrival-unavailable"><span class="tc-arrival-label">Arrival unavailable</span></div><p class="tc-arrival-reason">${esc(metrics.arrivalUnavailableReason || 'Required schedule data is missing for a later leg.')}</p>`;
  }
  if (!metrics.finalArr) return '';
  if (!metrics.arrivalIsStationOnly && metrics.breakdown && Number.isFinite(metrics.breakdown.arriveEarlyMin)) {
    const early = metrics.breakdown.arriveEarlyMin;
    const spare = early >= 0 ? `${early} min to spare` : `<span class="tight">${Math.abs(early)} min LATE</span> for your target`;
    return `<div class="tc-arrival"><span class="tc-arrival-time">${fmtClock(metrics.finalArr)}</span><span class="tc-arrival-label">Arrive destination · ${spare}</span></div>`;
  }
  return `<div class="tc-arrival"><span class="tc-arrival-time">${fmtClock(metrics.finalArr)}</span><span class="tc-arrival-label">Station arrival${metrics.mode === 'arrive_by' ? ' — no walking estimate saved' : ''}</span></div>`;
}

// Phase 3 final data correction (Issue 3): the ONE place the small,
// secondary countdown's label text is composed, used by BOTH the full
// render (renderCountdown()) and the 1-second in-place tick update
// (startTicking()) so the two can never drift out of sync again (the prior
// bug: the ticker overwrote this node with the bare digits only, dropping
// the "Leaves in" label after the very first tick).
function countdownLabel(msAway) {
  return `Time until departure · ${fmtCountdown(msAway)}`;
}

function renderCountdown() {
  const box = el('countdown');
  const c = activeCommute();
  const userCommutes = commutes.filter(c => !isDemoCommute(c));
  
  // Welcome screen countdown area (matches dashboard)
  if (!mtaTechnicalDemo && userCommutes.length === 0 && c?.roundTripId !== DEMO_ROUND_TRIP_ID) {
    box.textContent = '';
    return;
  }
  
  if (!c || !c.legs.length) {
    box.innerHTML = `<div class="cd-empty"><p class="hint">Select a commute to start</p></div>`;
    return;
  }
  if (activeLegIndex >= c.legs.length) activeLegIndex = c.legs.length - 1;

  const leg = c.legs[activeLegIndex];
  const info = ScheduleService.describeService(leg.serviceId);
  const now = new Date();
  const status = legStatus(leg);
  const isLive = ScheduleService.isLive(leg.serviceId);
  const isScheduled = ScheduleService.isScheduled(leg.serviceId);
  const isDemo = ScheduleService.isDemo(leg.serviceId);
  // Offer an opt-in migration when a published-schedule equivalent exists for
  // this commute and it isn't already on scheduled data.
  const isGuidedDemo = c.roundTripId === DEMO_ROUND_TRIP_ID;
  const migratable = !isGuidedDemo && commuteHasScheduledEquivalent(c);

  // Keep the live cache warm; re-render when fresh data lands.
  if (isLive) maybeRefreshLive(leg, renderCountdown);

  const legHdr = `Leg ${activeLegIndex + 1} of ${c.legs.length} · ${esc(c.name)}`;

  // LIVE leg still loading its first response.
  if (status === 'LOADING') {
    box.innerHTML = `
      <div class="cd-card today-card state-none">
        <div class="cd-leg">${legHdr}</div>
        <div class="cd-op" style="--op:${info ? info.operatorColor : '#8b5cf6'}"><span class="cd-op-dot"></span>${info ? esc(info.operatorName) : ''}</div>
        <div class="cd-status loading">FETCHING LIVE DATA…</div>
        <p class="hint">Contacting the official MTA GTFS-Realtime feed for ${info ? esc(info.originName) : 'this station'}…</p>
      </div>`;
    return;
  }

  // A leg that could not be used reliably — honest UNAVAILABLE state. Applies to
  // both a failing LIVE feed and an expired/missing SCHEDULED timetable.
  if (status === 'UNAVAILABLE') {
    const reason = isLive
      ? (ScheduleService.liveState(leg.serviceId).reason || 'live data unavailable')
      : (ScheduleService.scheduledState(leg.serviceId).reason || 'schedule data unavailable');
    const footnote = isLive
      ? 'The live MTA feed couldn’t be used right now. No departure is shown rather than guessing.'
      : 'The published timetable couldn’t be used (e.g. expired or not loaded). No departure is shown rather than guessing.';
    box.innerHTML = `
      <div class="cd-card today-card state-none">
        <div class="cd-leg">${legHdr}</div>
        <div class="cd-op" style="--op:${info ? info.operatorColor : '#8b5cf6'}"><span class="cd-op-dot"></span>${info ? esc(info.operatorName) : ''}</div>
        <div class="cd-status unavailable">UNAVAILABLE</div>
        <div class="cd-details" style="margin-top:14px">
          <div class="cd-row"><span class="cd-k">Station</span><span class="cd-v">${info ? esc(info.originName) : '—'}</span></div>
          ${info && info.line ? `<div class="cd-row"><span class="cd-k">Line</span><span class="cd-v">${esc(info.line)}${isLive ? ' train' : ''}</span></div>` : ''}
          <div class="cd-row"><span class="cd-k">Reason</span><span class="cd-v">${esc(reason)}</span></div>
        </div>
        ${isLive ? '<div class="cd-actions"><button class="btn btn-ghost" id="retryLiveBtn">Retry live feed</button></div>' : ''}
        <p class="cd-note">${footnote}</p>
      </div>`;
    const r = document.getElementById('retryLiveBtn');
    if (r) r.addEventListener('click', () => { delete ScheduleService._liveCache[leg.serviceId]; renderCountdown(); });
    return;
  }

  const sel = selectLegDepartures(c, activeLegIndex, now);
  const deps = sel.deps;
  const transfer = sel.transfer;
  const plan = sel.plan;

  // Arrive-by (or any leg-1 mode) with no feasible journey -> honest explanation,
  // never an invented or unrelated early-morning recommendation. Phase 3
  // refinement (Issue 1): explicitly distinguish "today's deadline already
  // passed, and no later day in the next week works either" from any other
  // infeasibility reason, instead of one generic message.
  if (activeLegIndex === 0 && plan && !plan.feasible) {
    const isArriveBy = plan.mode === 'arrive_by';
    box.innerHTML = `
      <div class="cd-card today-card state-none">
        <div class="tc-head"><span class="tc-name">${esc(c.name)}</span><span class="tc-mode">${esc(modeLabel(c))}</span></div>
        <div class="cd-op" style="--op:${info ? info.operatorColor : '#8b5cf6'}"><span class="cd-op-dot"></span>${info ? esc(info.operatorName) : ''}</div>
        <div class="cd-status unavailable">UNAVAILABLE</div>
        <div class="cd-details" style="margin-top:14px">
          ${c.arrivalGoal && isArriveBy ? `<div class="cd-row"><span class="cd-k">Target arrival</span><span class="cd-v">${esc(c.arrivalGoal)}</span></div>` : ''}
          <div class="cd-row"><span class="cd-k">Reason</span><span class="cd-v">${esc(plan.reason || 'no feasible journey')}</span></div>
        </div>
        <p class="cd-note">${isArriveBy ? `No connection in the next 8 days reaches your ${esc(c.arrivalGoal || 'target')} deadline with at least ${MIN_TRANSFER_BUFFER_MIN} min transfer buffer. ` : ''}No recommendation is shown rather than suggesting a train that doesn’t meet your arrival goal.</p>
      </div>`;
    return;
  }

  // Honest UNAVAILABLE when a CONNECTING leg has no departure that clears the
  // minimum transfer buffer (e.g. the last feasible train has gone / service ended).
  if (transfer && !deps.length) {
    const soon = transfer.soonest;
    box.innerHTML = `
      <div class="cd-card today-card state-none">
        <div class="tc-head"><span class="tc-name">${esc(c.name)}</span><span class="tc-mode">${esc(modeLabel(c))}</span></div>
        <div class="cd-op" style="--op:${info ? info.operatorColor : '#8b5cf6'}"><span class="cd-op-dot"></span>${info ? esc(info.operatorName) : ''}</div>
        <div class="cd-status unavailable">UNAVAILABLE</div>
        <div class="cd-details" style="margin-top:14px">
          <div class="cd-row"><span class="cd-k">Transfer at</span><span class="cd-v">${info ? esc(info.originName) : '—'}</span></div>
          <div class="cd-row"><span class="cd-k">You arrive</span><span class="cd-v">${fmtClock(transfer.prevArr)}</span></div>
          <div class="cd-row"><span class="cd-k">Reason</span><span class="cd-v">No onward departure is at least ${transfer.buffer} min after you arrive.</span></div>
          ${soon ? `<div class="cd-row"><span class="cd-k">Soonest</span><span class="cd-v">${fmtClock(soon.when)} — only ${transfer.soonestWindowMin} min after arrival</span></div>` : ''}
        </div>
        <div class="cd-actions">${activeLegIndex > 0 ? '<button class="btn btn-ghost" id="prevLegBtn">\u2190 Previous leg</button>' : ''}</div>
        <p class="cd-note">No connection is shown rather than suggesting one you can’t make. Minimum transfer buffer: ${transfer.buffer} min.</p>
      </div>`;
    const pv = document.getElementById('prevLegBtn');
    if (pv) pv.addEventListener('click', () => { activeLegIndex -= 1; legBoarded.length = activeLegIndex; renderCountdown(); });
    return;
  }

  if (!info || !deps.length) {
    box.innerHTML = `
      <div class="cd-card today-card state-none">
        <div class="cd-leg">Leg ${activeLegIndex + 1} of ${c.legs.length}</div>
        <div class="cd-route">${info ? esc(info.originName) : 'Unknown service'}</div>
        <p class="hint">No upcoming departures found for this leg in the next few days.</p>
      </div>`;
    return;
  }

  // Fire a PostHog event the first time a live-powered countdown is shown.
  if (status === 'LIVE') capturedLiveView(c.id, leg.serviceId);

  const primary = deps[0];
  const following = deps[1] || null;
  const msAway = primary.when - now;
  const minsAway = msAway / 60000;

  // Urgency states (safety-conscious wording — never "run").
  let state, headline;
  if (minsAway <= 1) { state = 'go'; headline = 'Go now'; }
  else if (minsAway <= 4) { state = 'soon'; headline = 'Leaving soon'; }
  else { state = 'comfy'; headline = 'Comfortable'; }

  // Phase 3 Today-screen redesign: visual hierarchy is A) commute name +
  // honest source badge, B) next scheduled departure (large), C) final
  // arrival/buffer (station-vs-destination labeled), D/E) full ordered
  // timeline with transfers, small/secondary countdown, F) secondary actions.
  // All numbers below come from the SAME calculateJourneyMetrics()/journeyBreakdown()
  // already used elsewhere (no second, independent timetable lookup, no
  // hardcoded mockup values).
  const destLabel = c.destinationLabel || (ScheduleService.describeService(c.legs[c.legs.length - 1].serviceId) || {}).destinationName || 'destination';
  const metrics = activeLegIndex === 0 ? calculateJourneyMetrics(c, 0, now) : null;

  const route = commuteRouteLabel(c);
  const dayLabel = plan && !plan.isToday ? ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][plan.date.getDay()] : 'Today';
  const routeLine = activeLegIndex === 0 ? `<div class="tc-route-line">${dayLabel} · ${route}</div>` : '';
  const opRow = metrics
    ? '' // the operator/line for leg 1 is already shown in the timeline below -- avoid duplication
    : `<div class="cd-op" style="--op:${info.operatorColor}"><span class="cd-op-dot"></span>${esc(info.operatorName)}${info.line ? ' · ' + esc(info.line) : ''}</div>`;

  const modeChip = `<span class="tc-mode">${esc(modeLabel(c))}</span>`;
  const nextServiceNote = (activeLegIndex === 0 && plan?.mode === 'arrive_by' && plan.feasible && !plan.isToday)
    ? `<p class="tc-deadline-note">Next eligible service day: ${esc(dayLabel)}. Arrival target: ${esc(c.arrivalGoal || 'your target time')}.</p>`
    : '';

  // Single source badge + concise footnote (shown once; no repeated SCHEDULED chips) --
  // ONE helper (sourceBadge()) also drives the Ride-home section's badge below.
  const badge = sourceBadge(leg);
  const statusPill = badge.pill;
  const note = badge.note;
  let freshness = '';
  if (isLive) {
    const ts = ScheduleService.liveState(leg.serviceId).feedTs;
    if (ts) freshness = `<div class="cd-fresh">MTA feed updated ${Math.max(0, Math.round(Date.now() / 1000 - ts))}s ago</div>`;
  }

  const arrivalHtml = metrics ? arrivalSummaryHtml(metrics) : '';
  const timelineHtml = metrics ? buildTimelineHtml(c, metrics, destLabel) : '';
  const rideHome = !mtaTechnicalDemo && activeLegIndex === 0 ? rideHomeHtml(c, now) : '';
  // Phase 3 refinement (Issue 2): the schematic map is already superseded by
  // the always-visible timeline above for a full journey; keep it available
  // but demoted into the collapsible details rather than dominating Today.
  const mapHtml = c.legs.length >= 2 ? journeyMapSvg(c, activeLegIndex, legBoarded) : '';

  // Current leg's departure + (scheduled) arrival. Only shown inline in the
  // small countdown line when the arrival summary above doesn't already
  // cover it (leg 2+, or no metrics available), so arrival time is never
  // stated twice.
  // BUG FIX (Phase 3 final data correction, Issue 3): this used to be
  // concatenated directly into the SAME text node the 1-second ticker
  // rewrites (#cdTimer) -- startTicking() only ever wrote the raw countdown
  // back into that node, so after the first tick this "arrives HH:MM" text
  // (and the "Leaves in" label itself) silently disappeared. Rendered as
  // its own, separate, untouched element instead.
  const curArrLine = (!arrivalHtml && primary.arr) ? `<div class="tc-next-arr">Arrives ${fmtClock(primary.arr)}</div>` : '';
  const tight = transfer && transfer.windowMin != null && transfer.windowMin < RECOMMENDED_COMFORT_MIN;
  // Phase 3 refinement (Issue 2): "Board at"/"Toward" and the transfer/next-
  // departure rows duplicated the always-visible timeline above whenever a
  // full timeline was rendered; now only shown here when the timeline is
  // NOT present (leg 2+ boarding, or partial/no metrics) so nothing is lost.
  const transferRow = (transfer && !timelineHtml)
    ? `<div class="cd-row cd-row-transfer"><span class="cd-k">Transfer · ${info ? esc(info.originName) : ''}</span><span class="cd-v">arrive ${fmtClock(transfer.prevArr)} · ${transfer.windowMin} min to board <span class="cd-buf">(min ${transfer.buffer})</span>${tight ? ' <span class="tight">Tight</span>' : ''}</span></div>`
    : '';
  const nextDepRow = (following && !timelineHtml) ? `<div class="cd-row"><span class="cd-k">Next departure on this line</span><span class="cd-v">${fmtClock(following.when)}</span></div>` : '';
  const boardTowardRows = !timelineHtml
    ? `<div class="cd-row"><span class="cd-k">Board at</span><span class="cd-v">${esc(info.originName)}</span></div>
       <div class="cd-row"><span class="cd-k">Toward</span><span class="cd-v">${esc(info.destinationName)}</span></div>`
    : '';

  // Phase 3: redesigned, simplified Today card (Issues 2 & 3). Countdown kept
  // (per requirement), but demoted to a small secondary line under the
  // prominent next-departure time -- never a dominant seconds-based timer.
  // Manual leg advancement (Issue 4) is phrased and styled as a deliberate
  // confirmation the rider takes, not a default/assumed state.
  box.innerHTML = `
    <div class="cd-card today-card state-${state}">
      <div class="tc-head">
        <span class="tc-name">${esc(c.name)}</span>
        ${statusPill}
      </div>
      <div class="cd-meta">
        ${modeChip}
        <span class="cd-meta-item">Leg ${activeLegIndex + 1} of ${c.legs.length}</span>
      </div>
      ${routeLine}
      ${nextServiceNote}
      ${opRow}
      <div class="tc-next">
        <div class="tc-next-time">${fmtClock(primary.when)}</div>
        <div class="tc-next-sub" id="cdTimer" aria-live="polite">${countdownLabel(msAway)}</div>
        ${curArrLine}
      </div>
      ${arrivalHtml}
      ${!mtaTechnicalDemo ? '<button class="link-btn today-ask-jump" type="button" id="todayAskJump">Ask about this trip ↓</button>' : ''}
      ${timelineHtml}
      ${rideHome}
      ${freshness ? `<div class="cd-freshness">${freshness}</div>` : ''}

      <div class="cd-actions">
        <button class="btn btn-ghost" id="onTrainBtn">${activeLegIndex < c.legs.length - 1 ? "Confirm boarding \u2192 next leg" : "Confirm boarding \u2713"}</button>
        ${activeLegIndex > 0 ? '<button class="btn btn-ghost" id="prevLegBtn">\u2190 Previous leg</button>' : ''}
      </div>

      <details class="cd-more">
        <summary>More details</summary>
        ${mapHtml}
        <div class="cd-details">
          ${boardTowardRows}
          <div class="cd-row"><span class="cd-k">Direction</span><span class="cd-v">${esc(info.direction)}</span></div>
          ${transferRow}
          ${nextDepRow}
        </div>
        <p class="cd-note">${note}</p>
      </details>

      <div class="cd-foot">
        ${migratable ? '<button class="link-btn" id="migrateBtn">Use real schedule</button>' : ''}
        ${!isGuidedDemo && !mtaTechnicalDemo ? '<button class="link-btn" id="editCommuteBtn">Edit journey</button>' : ''}
      </div>
    </div>`;

  document.getElementById('todayAskJump')?.addEventListener('click', () => el('copilot-input').focus());
  el('onTrainBtn').addEventListener('click', () => {
    // Record the train the rider is boarding for THIS leg so the next leg can be
    // chosen from its scheduled arrival (transfer-aware), not the device clock.
    legBoarded[activeLegIndex] = { when: primary.when, arr: primary.arr || null };
    if (activeLegIndex < c.legs.length - 1) {
      activeLegIndex += 1;
      renderCountdown();
    } else {
      activeLegIndex = 0;              // commute complete — reset to first leg
      legBoarded = [];
      renderCountdown();
    }
  });
  const prev = document.getElementById('prevLegBtn');
  if (prev) prev.addEventListener('click', () => { activeLegIndex -= 1; legBoarded.length = activeLegIndex; renderCountdown(); });
  const mg = document.getElementById('migrateBtn');
  if (mg) mg.addEventListener('click', () => {
    const idx = commutes.findIndex(x => x.id === c.id);
    if (idx < 0) return;
    const r = migrateCommuteToScheduled(commutes[idx]);
    commutes[idx] = r.commute;          // preserves id, name, days, preferred times
    saveCommutes();
    legBoarded = [];
    activeLegIndex = 0;
    renderAll();
  });
  const ed = document.getElementById('editCommuteBtn');
  if (ed) ed.addEventListener('click', () => editCommuteViaCommutesScreen(c));
}

// The 1-second heartbeat. Updates just the timer text + urgency class in place
// (cheap), and re-renders fully when a departure passes so it rolls forward.
function startTicking() {
  if (tickHandle) clearInterval(tickHandle);
  tickHandle = setInterval(() => {
    const c = activeCommute();
    if (!c || !c.legs.length) return;
    const leg = c.legs[activeLegIndex];
    if (!leg) return;
    if (ScheduleService.isLive(leg.serviceId)) {
      maybeRefreshLive(leg, renderCountdown);
      if (legStatus(leg) !== 'LIVE') { renderCountdown(); return; }
    }
    const now = new Date();
    const deps = selectLegDepartures(c, activeLegIndex, now).deps; // transfer-aware for connecting legs
    const timer = document.getElementById('cdTimer');
    if (!deps.length || !timer) { renderCountdown(); return; }

    const msAway = deps[0].when - now;
    if (msAway <= 0) { renderCountdown(); return; } // departure passed -> roll to next

    const txt = fmtCountdown(msAway);
    // BUG FIX (Phase 3 final data correction, Issue 3): use the SAME labeled
    // text as the full render (countdownLabel()), not the bare digits --
    // previously this wiped out the "Leaves in"/label text after the first
    // tick, leaving an unlabeled "7:32:38".
    timer.textContent = countdownLabel(msAway);
    timer.classList.toggle('long', txt.length >= 7); // shrink long h:mm:ss timers (based on the raw digits' length)

    // Keep urgency state in sync without a full re-render.
    const card = timer.closest('.cd-card');
    const minsAway = msAway / 60000;
    let state = 'comfy', headline = 'Comfortable';
    if (minsAway <= 1) { state = 'go'; headline = 'Go now'; }
    else if (minsAway <= 4) { state = 'soon'; headline = 'Leaving soon'; }
    if (card && !card.classList.contains('state-' + state)) {
      card.className = 'cd-card today-card state-' + state;
      const h = card.querySelector('.cd-headline');
      if (h) h.textContent = headline; // no-op if the Phase 3 card has no .cd-headline element
    }
  }, 1000);
}

function renderAll() {
  renderDashboard();
  renderCountdown();
  placeAskPanel();
  startTicking();
}

// ===========================================================================
//  App shell navigation (Today / Commutes / Ask).
// ===========================================================================

// Human-readable local date for the header, e.g. "Tuesday, Dec 1".
function headerDateLabel(now) {
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${days[now.getDay()]}, ${months[now.getMonth()]} ${now.getDate()}`;
}

// Simple time-of-day greeting. Never claims live/verified status (e.g. never
// "On time") -- purely a local-clock-based greeting, matching Part 3/4's
// explicit "contextual greeting" requirement without inventing data.
function headerGreeting(now) {
  const h = now.getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

// Render the persistent purple header's date + title, based on the active tab.
function renderHeader() {
  const dateEl = el('headerDate');
  const titleEl = el('headerTitle');
  if (!dateEl || !titleEl) return;
  const now = new Date();
  dateEl.textContent = headerDateLabel(now);
  if (activeTab === 'today') {
    titleEl.textContent = headerGreeting(now);
  } else if (activeTab === 'commutes') {
    titleEl.textContent = 'Your commutes';
  } else if (activeTab === 'ask') {
    titleEl.textContent = 'Commute assistant';
  }
}

// Move one panel and its existing event handlers, input, and transcript.
function placeAskPanel() {
  const panel = document.getElementById('ask-panel');
  if (!panel) return;
  const inline = activeTab === 'today';
  const container = el(inline ? 'today-ask' : 'view-ask');
  if (panel.parentNode !== container) container.appendChild(panel);
  const commute = activeCommute();
  panel.hidden = inline && (Boolean(mtaTechnicalDemo) || !commute ||
    (commute.roundTripId !== DEMO_ROUND_TRIP_ID && !commutes.some(c => !isDemoCommute(c))));
  if (inline && !panel.hidden) renderAskContext();
}

// Switch views without recreating the Ask transcript.
function switchTab(tab) {
  const enteringAsk = tab === 'ask' && activeTab !== 'ask';
  activeTab = tab;
  el('view-ask').classList.toggle('active', tab === 'ask');

  const todayView = el('view-today');
  if (todayView) todayView.classList.toggle('active', tab === 'today');

  const navTodayBtn = el('navTodayBtn'), navCommutesBtn = el('navCommutesBtn'), navAskBtn = el('navAskBtn');
  if (navTodayBtn) navTodayBtn.setAttribute('aria-selected', String(tab === 'today'));
  if (navCommutesBtn) navCommutesBtn.setAttribute('aria-selected', String(tab === 'commutes'));
  if (navAskBtn) navAskBtn.setAttribute('aria-selected', String(tab === 'ask'));

  // Render the dedicated Commutes screen when its tab opens.
  const commutesView = el('view-commutes');
  if (commutesView) commutesView.classList.toggle('active', tab === 'commutes');
  if (tab === 'commutes') {
    renderCommutesScreen();
  }
  const drawerEl = el('drawer');
  if (tab !== 'commutes' && drawerEl && drawerEl.classList.contains('open')) {
    closeDrawer();
  }

  placeAskPanel();
  if (enteringAsk) {
    renderAskContext();
    window.posthog && posthog.capture('opened_copilot');
  }

  renderHeader();
}

function initAppShell() {
  const navTodayBtn = el('navTodayBtn'), navCommutesBtn = el('navCommutesBtn'), navAskBtn = el('navAskBtn');
  if (navTodayBtn) navTodayBtn.addEventListener('click', () => switchTab('today'));
  if (navCommutesBtn) navCommutesBtn.addEventListener('click', () => switchTab('commutes'));
  if (navAskBtn) navAskBtn.addEventListener('click', () => switchTab('ask'));

  if (mtaTechnicalDemo) el('mainNav').hidden = true;
  switchTab('today');
}

// ===========================================================================
//  Minimal onboarding — create & name a commute with multiple legs.
// ===========================================================================

function serviceOptions(selectedId) {
  return ScheduleService.services.filter(service => (!service.live && !service.demoOnly) || service.id === selectedId).map(s => {
    const info = ScheduleService.describeService(s.id);
    const label = `${info.operatorShort}: ${info.originName} \u2192 ${info.destinationName}`;
    return `<option value="${s.id}" ${s.id === selectedId ? 'selected' : ''}>${esc(label)}</option>`;
  }).join('');
}

// Draft held in memory while the sheet is open.
let draft = null;

function openOnboarding() {
  draft = {
    _editId: null,
    name: '',
    recurringDays: [1, 2, 3, 4, 5],
    scheduleMode: 'arrive_by',
    arrivalGoal: '09:00',
    arrivalBuffer: 10,
    walkMinutes: 0,
    legs: [{ serviceId: ScheduleService.services[0].id, preferredTime: 'next' }]
  };
  renderOnboarding();
  el('sheet').classList.add('open');
}

// Pre-fill a sample demo journey (Port Imperial → Hoboken → 33rd St)
// User must explicitly save it; this does NOT auto-add to My Commutes.
function openSampleJourney() {
  draft = {
    _editId: null,
    name: 'Sample Journey',
    recurringDays: [1, 2, 3, 4, 5], // Weekdays
    scheduleMode: 'arrive_by',
    arrivalGoal: '10:30',
    arrivalBuffer: 10,
    walkMinutes: 10,
    legs: [
      { serviceId: 'hblr_port_imperial_to_hblr_hoboken', preferredTime: 'next' },
      { serviceId: 'path_hoboken_to_path_33rd', preferredTime: 'next' }
    ]
  };
  renderOnboarding();
  el('sheet').classList.add('open');
}

// Edit an existing commute in place (preserves its id when saved). Pre-fills the
// sheet from the commute's current settings; nothing is changed until the user saves.
function openEditCommute(c) {
  draft = {
    _editId: c.id,
    name: c.name || '',
    recurringDays: (c.recurringDays || []).slice(),
    scheduleMode: commuteMode(c),
    arrivalGoal: c.arrivalGoal || '09:00',
    arrivalBuffer: commuteArrivalBuffer(c),
    walkMinutes: commuteWalkMinutes(c),
    legs: c.legs.map(l => ({ serviceId: l.serviceId, preferredTime: l.preferredTime }))
  };
  renderOnboarding();
  el('sheet').classList.add('open');
}
function closeOnboarding() {
  el('sheet').classList.remove('open');
  draft = null;
}

function renderOnboarding() {
  const body = el('sheetBody');
  const title = document.getElementById('sheetTitle');
  if (title) title.textContent = draft._editId ? 'Edit commute' : 'New commute';
  const dayToggles = DAY_LABELS.map((lbl, i) =>
    `<button type="button" class="day-toggle ${draft.recurringDays.includes(i) ? 'on' : ''}" data-day="${i}">${lbl}</button>`
  ).join('');

  const legRows = draft.legs.map((leg, i) => `
    <div class="leg-edit" data-leg="${i}">
      <div class="leg-edit-head">
        <span>Leg ${i + 1}</span>
        ${draft.legs.length > 1 ? `<button type="button" class="link-btn danger" data-remove="${i}">Remove</button>` : ''}
      </div>
      <label class="fld">
        <span class="fld-k">Service</span>
        <select data-field="serviceId" data-leg="${i}">${serviceOptions(leg.serviceId)}</select>
      </label>
      <label class="fld">
        <span class="fld-k">Departure</span>
        <select data-field="preferredTime" data-leg="${i}">
          <option value="next" ${leg.preferredTime === 'next' ? 'selected' : ''}>Next available train</option>
          ${departureTimeOptions(leg.serviceId, leg.preferredTime, draft.recurringDays)}
        </select>
      </label>
    </div>`).join('');

  body.innerHTML = `
    <label class="fld">
      <span class="fld-k">Commute name</span>
      <input id="draftName" type="text" placeholder="e.g. Morning to NYU" value="${esc(draft.name)}" />
    </label>

    <div class="fld">
      <span class="fld-k">Repeats on</span>
      <div class="day-row">${dayToggles}</div>
    </div>

    <div class="fld">
      <span class="fld-k">How to schedule</span>
      <select id="draftMode">
        <option value="arrive_by" ${draft.scheduleMode === 'arrive_by' ? 'selected' : ''}>Arrive by a target time</option>
        <option value="fixed" ${draft.scheduleMode === 'fixed' ? 'selected' : ''}>Fixed departure train</option>
        <option value="next_available" ${draft.scheduleMode === 'next_available' ? 'selected' : ''}>Next available (immediate)</option>
      </select>
    </div>
    ${draft.scheduleMode === 'arrive_by' ? `
    <div class="fld fld-inline">
      <label class="fld-sub"><span class="fld-k">Target arrival</span><input id="draftGoal" type="time" value="${esc(draft.arrivalGoal || '09:00')}" /></label>
      <label class="fld-sub"><span class="fld-k">Arrive buffer (min)</span><input id="draftBuffer" type="number" min="0" max="120" value="${Number(draft.arrivalBuffer)}" /></label>
      <label class="fld-sub"><span class="fld-k">Walking time (min)</span><input id="draftWalk" type="number" min="0" max="120" value="${Number(draft.walkMinutes)}" /></label>
    </div>
    <p class="fld-hint">We plan backward from your target so you arrive at least the buffer early. Walking time is from the final station to your destination — <strong>0 means none entered</strong>, not that no walk is needed.</p>` : ''}
    ${draft.scheduleMode === 'fixed' ? '<p class="fld-hint">Pick each leg’s specific departure below (leg 1 is the train you board).</p>' : ''}
    ${draft.scheduleMode === 'next_available' ? '<p class="fld-hint">Shows the soonest departure from now — best for an immediate, one-off trip.</p>' : ''}

    <div class="legs-edit">${legRows}</div>
    <button type="button" class="btn btn-ghost" id="addLegBtn">+ Add leg</button>

    <div class="sheet-actions">
      <button type="button" class="btn" id="saveCommuteBtn">Save commute</button>
      <button type="button" class="btn btn-ghost" id="cancelCommuteBtn">Cancel</button>
    </div>
    <p class="cd-note">Port Imperial → Hoboken → 33rd Street uses clearly-labeled <strong>SIMULATED</strong> times (DEMO). Times Square uses <strong>LIVE</strong> MTA data. These are NOT real PATH/HBLR schedules.</p>`;

  // Wire up inputs.
  el('draftName').addEventListener('input', e => { draft.name = e.target.value; });

  const modeSel = document.getElementById('draftMode');
  if (modeSel) modeSel.addEventListener('change', e => { draft.scheduleMode = e.target.value; renderOnboarding(); });
  const goalEl = document.getElementById('draftGoal');
  if (goalEl) goalEl.addEventListener('input', e => { draft.arrivalGoal = e.target.value; });
  const bufEl = document.getElementById('draftBuffer');
  if (bufEl) bufEl.addEventListener('input', e => { const v = parseInt(e.target.value, 10); draft.arrivalBuffer = Number.isFinite(v) ? v : 0; });
  const walkEl = document.getElementById('draftWalk');
  if (walkEl) walkEl.addEventListener('input', e => { const v = parseInt(e.target.value, 10); draft.walkMinutes = Number.isFinite(v) ? v : 0; });

  body.querySelectorAll('[data-day]').forEach(btn => {
    btn.addEventListener('click', () => {
      const d = +btn.getAttribute('data-day');
      const idx = draft.recurringDays.indexOf(d);
      if (idx >= 0) draft.recurringDays.splice(idx, 1); else draft.recurringDays.push(d);
      draft.recurringDays.sort();
      renderOnboarding();
    });
  });

  body.querySelectorAll('select[data-field]').forEach(sel => {
    sel.addEventListener('change', e => {
      const i = +sel.getAttribute('data-leg');
      const field = sel.getAttribute('data-field');
      draft.legs[i][field] = e.target.value;
      if (field === 'serviceId') { draft.legs[i].preferredTime = 'next'; renderOnboarding(); }
    });
  });

  body.querySelectorAll('[data-remove]').forEach(btn => {
    btn.addEventListener('click', () => {
      draft.legs.splice(+btn.getAttribute('data-remove'), 1);
      renderOnboarding();
    });
  });

  el('addLegBtn').addEventListener('click', () => {
    draft.legs.push({ serviceId: ScheduleService.services[0].id, preferredTime: 'next' });
    renderOnboarding();
  });

  el('saveCommuteBtn').addEventListener('click', saveDraft);
  el('cancelCommuteBtn').addEventListener('click', closeOnboarding);
}

function departureTimeOptions(serviceId, selected, days) {
  const svc = ScheduleService.service(serviceId);
  // SCHEDULED services: list actual published departure times that run on the
  // chosen days (so weekend-only drafts don't show weekday trains, etc.).
  if (svc && (svc.dataBasis === 'scheduled' || svc.dataBasis === 'demo')) {
    const times = ScheduleService.scheduledDepartureTimes(serviceId, days && days.length ? days : [0, 1, 2, 3, 4, 5, 6]);
    if (!times.length) {
      return `<option value="next" disabled>No scheduled trains on the selected days</option>`;
    }
    return times.map(t => {
      const [h, m] = t.split(':').map(Number);
      const d = new Date(); d.setHours(h, m, 0, 0);
      const overnight = (h < 4) ? ' (overnight)' : '';
      return `<option value="${t}" ${t === selected ? 'selected' : ''}>Scheduled ${fmtClock(d)}${overnight}</option>`;
    }).join('');
  }
  if (!svc || !Array.isArray(svc.departures)) return '';
  return svc.departures.map(t => {
    const [h, m] = t.split(':').map(Number);
    const d = new Date(); d.setHours(h, m, 0, 0);
    return `<option value="${t}" ${t === selected ? 'selected' : ''}>Usually ${fmtClock(d)}</option>`;
  }).join('');
}

function saveDraft() {
  if (!draft.name.trim()) { draft.name = 'My commute'; }
  if (!draft.legs.length) { closeOnboarding(); return; }
  const commute = {
    id: draft._editId || randId('cmt_'),
    name: draft.name.trim(),
    recurringDays: draft.recurringDays.slice().sort(),
    scheduleMode: draft.scheduleMode,
    arrivalBuffer: Number.isFinite(draft.arrivalBuffer) ? draft.arrivalBuffer : 10,
    walkMinutes: Number.isFinite(draft.walkMinutes) ? draft.walkMinutes : 0,
    legs: draft.legs.map(l => ({ serviceId: l.serviceId, preferredTime: l.preferredTime }))
  };
  if (draft.scheduleMode === 'arrive_by') commute.arrivalGoal = (draft.arrivalGoal || '09:00');
  // Preserve a destination label (e.g. "NYU") set on an existing/flagship commute.
  if (draft._editId) {
    const existing = commutes.find(x => x.id === draft._editId);
    if (existing && existing.destinationLabel) commute.destinationLabel = existing.destinationLabel;
  }
  if (draft._editId) {
    const idx = commutes.findIndex(x => x.id === draft._editId);
    if (idx >= 0) commutes[idx] = commute; else commutes.push(commute);
  } else {
    commutes.push(commute);
  }
  saveCommutes();
  activeCommuteId = commute.id;
  activeLegIndex = 0;
  legBoarded = [];
  closeOnboarding();
  renderAll();
}

// ===========================================================================
//  Boot
// ===========================================================================

async function init() {
  let res;
  try {
    res = await fetch('data/mock_schedule.json?v=' + Date.now(), { cache: 'no-store' });
  } catch (e) {
    throw new Error('Could not fetch mock_schedule.json (are you serving over http, not file://?).');
  }
  if (!res.ok) throw new Error(`mock_schedule.json returned HTTP ${res.status}.`);
  try {
    SCHEDULE = await res.json();
  } catch (e) {
    throw new Error('mock_schedule.json is not valid JSON.');
  }
  if (!SCHEDULE || !Array.isArray(SCHEDULE.services) || !Array.isArray(SCHEDULE.operators)) {
    throw new Error('mock_schedule.json is missing "services" or "operators".');
  }

  ScheduleService.init(SCHEDULE);

  // Load preprocessed SCHEDULED timetables (PATH / HBLR) if present. These are
  // generated locally by tools/build_schedules.mjs and are git-ignored pending
  // redistribution approval, so a fresh clone simply has none (Build 2 behavior).
  // Any fetch/parse failure is ignored: the app keeps working with MOCK + LIVE.
  for (const f of ['data/path_schedule.json', 'data/hblr_schedule.json']) {
    try {
      const r = await fetch(f + '?v=' + Date.now(), { cache: 'no-store' });
      if (r.ok) ScheduleService.addScheduledDoc(await r.json());
    } catch (e) { /* optional dataset — ignore when absent */ }
  }

  // Public fallback: if NO real SCHEDULED services loaded (the git-ignored PATH/
  // HBLR files are absent, e.g. on GitHub Pages), load the committed, clearly
  // labeled synthetic DEMO dataset so the full arrive-by workflow still works.
  // When real scheduled data IS present (authorized local testing), we skip the
  // demo so SCHEDULED behavior is preserved and never shadowed.
  if (!ScheduleService.services.some(s => s.dataBasis === 'scheduled')) {
    try {
      const r = await fetch('data/demo_schedule.json?v=' + Date.now(), { cache: 'no-store' });
      if (r.ok) ScheduleService.addScheduledDoc(await r.json());
    } catch (e) { /* demo dataset optional — ignore on failure */ }
  }

  loadCommutes();
  mtaTechnicalDemo = mtaDemoForLocation(window.location?.hash);

  const choice = readStartupChoice();
  activeCommuteId = initialCommuteId(new Date(), choice);
  addDemoRoundTripSchedule();
  activeLegIndex = 0;
  legBoarded = [];

  renderAll();

  el('sheet').addEventListener('click', e => {
    if (e.target.id !== 'sheet') return;
    if (tripDraft) closeRoundTripSetup(); else closeOnboarding();
  });

  // Close the drawer by tapping its backdrop or Close.
  el('drawer').addEventListener('click', e => { if (e.target.id === 'drawer') closeDrawer(); });
  el('drawerCloseBtn').addEventListener('click', closeDrawer);

  // Build 5: Initialize Connection Copilot chat interface
  initCopilot();

  // Build 5 Phase 2: initialize the app shell (header + bottom nav). Must
  // run after loadCommutes()/renderAll()/initCopilot() so it can correctly
  // detect first-run and wire the already-rendered nav/drawer/chat elements.
  initAppShell();
  if (!mtaTechnicalDemo && !activeCommuteId && choice === 'create') beginWelcomeSetup();
}

// ===========================================================================
//  Build 5: Connection Copilot Integration
// ===========================================================================

function initCopilot() {
  const form = el('ask-form');
  const input = el('copilot-input');
  const suggestionsContainer = el('copilot-suggestions');

  el('ask-setup').addEventListener('click', () => {
    switchTab('commutes');
    el('navCommutesBtn').focus();
  });

  const canUsePrivateAI = window.location?.origin === 'http://127.0.0.1:8000';
  const aiToggle = el('ask-ai-toggle');
  el('ask-ai-options').hidden = !canUsePrivateAI;
  aiToggle.checked = false;
  let optInRevision = 0;
  aiToggle.addEventListener('change', () => { optInRevision++; });
  let pending = false;
  let prior = null;

  const sendMessage = async () => {
    if (pending) return;
    const text = input.value.trim();
    if (!text) return;

    // Add user message
    addMessage('user', text);
    input.value = '';

    // Get active commute
    const commute = activeCommute();
    const parsed = parseIntent(text);
    const legAtSend = activeLegIndex;
    const previousIntent = prior?.commute === commute && prior?.leg === legAtSend ? prior.intent : null;
    let classification;
    if (canUsePrivateAI && aiToggle.checked && parsed.intent === 'unknown') {
      const revisionAtSend = optInRevision;
      pending = true;
      el('copilot-send-btn').disabled = true;
      try {
        const { classifyLocally } = await import('./ask_ai.mjs');
        classification = await classifyLocally(text, previousIntent, commutes);
      } catch {
        // AI failures keep the original deterministic result.
      } finally {
        pending = false;
        el('copilot-send-btn').disabled = false;
      }
      if (!aiToggle.checked || revisionAtSend !== optInRevision) classification = null;
      if (commute !== activeCommute() || legAtSend !== activeLegIndex) {
        // The answer would refer to a different journey.
        addMessage('assistant', 'Your journey view changed. Ask again about the current trip.');
        return;
      }
    }

    let resolved = parsed;
    let clarification;
    if (classification?.clarification === 'which_leg') {
      clarification = 'Which leg did you miss?';
    } else if (classification?.clarification === 'which_question') {
      clarification = 'Are you asking about a departure, connection, or arrival?';
    } else if (classification?.clarification === 'unsupported') {
      clarification = 'Ask can help with saved commute timing, connections, and missed trains.';
    } else if (classification?.clarification === 'none') {
      const { intent, leg } = classification;
      const index = leg === 'first' ? 0 : 1;
      const ordinals = new Set(text.toLowerCase().match(/\b(?:first|second)\b/g));
      if (intent === 'missed_train' && ordinals.size > 1) {
        clarification = 'Which leg did you miss?';
      } else if (leg === 'unspecified') {
        resolved = { intent, rawText: text };
      } else if (commute?.legs[index] && ordinals.has(leg)) {
        resolved = { intent, rawText: text, explicitLegIndex: index };
      } else {
        clarification = 'Which leg did you miss?';
      }
    }

    const response = clarification ? { text: clarification } : generateResponse(resolved, commute, new Date(), {
      calculateJourneyMetrics,
      legStatus,
      ScheduleService,
      commutePlan,
      selectLegDepartures,
      getSavedCommutes: () => commutes,
      suggestCommuteId,
      activeCommuteId,
      activeLegIndex,
      legBoarded
    });
    if (resolved.intent !== 'unknown') prior = { commute, leg: legAtSend, intent: resolved.intent };

    addMessage('assistant', response.text, response.card, Boolean(classification));
    updateSuggestions(response.suggestions || []);
    const conversation = el('ask-scroll');
    conversation.scrollTop = conversation.scrollHeight;

    window.posthog && posthog.capture('copilot_message_sent', { intent: resolved.intent });
  };

  document.getElementById('today-quick-questions')?.addEventListener('click', event => {
    if (!pending && event.target.classList.contains('copilot-suggestion')) {
      input.value = event.target.textContent;
      sendMessage();
    }
  });

  form.addEventListener('submit', event => {
    event.preventDefault();
    return sendMessage();
  });

  // Suggestion clicks
  suggestionsContainer.addEventListener('click', e => {
    if (!pending && e.target.classList.contains('copilot-suggestion')) {
      input.value = e.target.textContent;
      if (document.activeElement === e.target) el('ask-scroll').focus({ preventScroll: true });
      sendMessage();
    }
  });
}

function askJourneyContext(commute, index, now) {
  if (!commute?.legs?.length) {
    return { text: 'Add or select a commute in Commutes to get help with your trip.', suggestions: [], needsSetup: true };
  }
  const legIndex = Math.min(index, commute.legs.length - 1);
  const leg = commute.legs[legIndex];
  const info = ScheduleService.describeService(leg.serviceId);
  const weekday = commute.roundTripId === DEMO_ROUND_TRIP_ID || (now.getDay() >= 1 && now.getDay() <= 5);
  const suggestions = weekday ? ['I missed my train'] : [];
  // Only offer the operator-specific prompt when it identifies one leg.
  if (weekday && commute.legs.length > 1 &&
      commute.legs.filter(l => ScheduleService.describeService(l.serviceId)?.operatorId === 'PATH').length === 1) {
    suggestions.push('I missed the PATH');
  }

  const status = info ? legStatus(leg, now) : 'UNAVAILABLE';
  const selection = status === 'UNAVAILABLE' || status === 'LOADING' ? null : selectLegDepartures(commute, legIndex, now);
  const departure = selection?.deps[0]?.when;
  if (!departure) {
    const reason = status === 'LOADING' ? 'Checking the live feed.' : 'No eligible departure is available.';
    const label = status === 'LOADING' ? status : 'UNAVAILABLE';
    return { text: `${commute.name} · ${label}
${reason}`, suggestions };
  }

  const dateLabel = ymd(departure) === ymd(now) ? '' : `${headerDateLabel(departure)} at `;
  let text = `${commute.name}
${status} · ${info.operatorShort} from ${info.originName}, ${dateLabel}${fmtClock(departure)}.`;
  const metrics = legIndex === 0 ? calculateJourneyMetrics(commute, legIndex, now) : null;
  const nextLeg = commute.legs[1];
  const connection = metrics?.legs?.[1]?.dep || metrics?.secondDep;
  if (connection && nextLeg) {
    const nextInfo = ScheduleService.describeService(nextLeg.serviceId);
    const nextStatus = legStatus(nextLeg, now);
    if (nextInfo && nextStatus !== 'UNAVAILABLE' && nextStatus !== 'LOADING') {
      const connectionDate = ymd(connection) === ymd(departure) ? '' : `${headerDateLabel(connection)} at `;
      text += `
${nextStatus} · ${nextInfo.operatorShort} from ${nextInfo.originName}, ${connectionDate}${fmtClock(connection)}.`;
      if (suggestions.length < 2) suggestions.push('Can I make my connection?');
    }
  }
  if (suggestions.length < 2 && metrics?.finalArr) suggestions.push('What time will I arrive?');
  return { text, suggestions };
}

let lastAskContextKey;
function renderAskContext() {
  const commute = activeCommute();
  const context = askJourneyContext(commute, activeLegIndex, new Date());
  el('ask-context').textContent = context.text;
  el('ask-setup').hidden = !context.needsSetup;
  const key = JSON.stringify([commute?.id, activeLegIndex]);
  // Keep follow-up prompts for the same trip and leg.
  if (key !== lastAskContextKey || !el('copilot-messages').firstChild) updateSuggestions(context.suggestions);
  lastAskContextKey = key;
}

function addMessage(role, text, card = null, aiInterpreted = false) {
  const messagesContainer = document.getElementById('copilot-messages');
  if (!messagesContainer) return;

  const messageDiv = document.createElement('div');
  messageDiv.className = `copilot-message ${role}`;
  if (aiInterpreted) {
    const label = document.createElement('span');
    label.className = 'copilot-ai-label';
    label.textContent = 'AI interpretation';
    messageDiv.appendChild(label);
  }

  const bubble = document.createElement('div');
  bubble.className = 'copilot-bubble';
  bubble.style.whiteSpace = 'pre-wrap';
  const parts = role === 'user' ? [String(text)] : String(text).split(/\*\*([^*]+)\*\*/g);
  parts.forEach((part, index) => {
    if (index % 2 === 0) {
      bubble.appendChild(document.createTextNode(part));
    } else {
      const strong = document.createElement('strong');
      strong.textContent = part;
      bubble.appendChild(strong);
    }
  });
  messageDiv.appendChild(bubble);

  if (card) {
    const cardEl = renderCard(card);
    messageDiv.appendChild(cardEl);
  }

  messagesContainer.appendChild(messageDiv);
}

function renderCard(card) {
  const cardEl = document.createElement('div');
  cardEl.className = 'copilot-card';

  if (card.type === 'transfer') {
    cardEl.innerHTML = `
      <div class="copilot-card-row">
        <span class="copilot-card-label">Transfer at</span>
        <span class="copilot-card-value">${esc(card.station)}</span>
      </div>
      ${card.arriveAt ? `
      <div class="copilot-card-row">
        <span class="copilot-card-label">Arrive</span>
        <span class="copilot-card-value">${esc(card.arriveAt)}</span>
      </div>` : ''}
      ${card.departAt ? `
      <div class="copilot-card-row">
        <span class="copilot-card-label">Connecting train</span>
        <span class="copilot-card-value">${esc(card.departAt)}</span>
      </div>` : ''}
      ${card.transferMin !== null && card.transferMin !== undefined ? `
      <div class="copilot-card-row">
        <span class="copilot-card-label">Transfer time</span>
        <span class="copilot-card-value">${esc(card.transferMin)} min</span>
      </div>` : ''}
      ${card.feasibility ? `<span class="copilot-card-badge ${esc(card.feasibility.toLowerCase())}">${esc(card.feasibility)}</span>` : ''}
      ${card.dataSource ? `<span class="copilot-card-badge ${esc(card.dataSource.toLowerCase())}">${esc(card.dataSource)}</span>` : ''}
    `;
  } else if (card.type === 'departure') {
    cardEl.innerHTML = `
      ${card.operator ? `
      <div class="copilot-card-row">
        <span class="copilot-card-label">Operator</span>
        <span class="copilot-card-value">${esc(card.operator)}</span>
      </div>` : ''}
      ${card.station ? `
      <div class="copilot-card-row">
        <span class="copilot-card-label">From</span>
        <span class="copilot-card-value">${esc(card.station)}</span>
      </div>` : ''}
      ${card.departAt ? `
      <div class="copilot-card-row">
        <span class="copilot-card-label">Departs</span>
        <span class="copilot-card-value">${esc(card.departAt)}</span>
      </div>` : ''}
      ${card.headsign ? `
      <div class="copilot-card-row">
        <span class="copilot-card-label">Toward</span>
        <span class="copilot-card-value">${esc(card.headsign)}</span>
      </div>` : ''}
      ${card.dataSource ? `<span class="copilot-card-badge ${esc(card.dataSource.toLowerCase())}">${esc(card.dataSource)}</span>` : ''}
    `;
  } else if (card.type === 'arrival') {
    cardEl.innerHTML = `
      ${card.departAt ? `
      <div class="copilot-card-row">
        <span class="copilot-card-label">Depart</span>
        <span class="copilot-card-value">${esc(card.departAt)}</span>
      </div>` : ''}
      ${card.arriveAt ? `
      <div class="copilot-card-row">
        <span class="copilot-card-label">Arrive</span>
        <span class="copilot-card-value">${esc(card.arriveAt)}</span>
      </div>` : ''}
      ${card.totalMin ? `
      <div class="copilot-card-row">
        <span class="copilot-card-label">Total time</span>
        <span class="copilot-card-value">${esc(card.totalMin)} min</span>
      </div>` : ''}
      ${card.dataSource ? `<span class="copilot-card-badge ${esc(card.dataSource.toLowerCase())}">${esc(card.dataSource)}</span>` : ''}
    `;
  } else if (card.type === 'missed-train') {
    cardEl.innerHTML = `
      ${card.operator ? `
      <div class="copilot-card-row">
        <span class="copilot-card-label">Operator</span>
        <span class="copilot-card-value">${esc(card.operator)}</span>
      </div>` : ''}
      ${card.station ? `
      <div class="copilot-card-row">
        <span class="copilot-card-label">From</span>
        <span class="copilot-card-value">${esc(card.station)}</span>
      </div>` : ''}
      ${card.missedTime ? `
      <div class="copilot-card-row">
        <span class="copilot-card-label">Missed</span>
        <span class="copilot-card-value">${esc(card.missedTime)}</span>
      </div>` : ''}
      ${card.nextDepartAt ? `
      <div class="copilot-card-row">
        <span class="copilot-card-label">Next departure</span>
        <span class="copilot-card-value">${esc(card.nextDepartAt)}</span>
      </div>` : ''}
      ${card.headsign ? `
      <div class="copilot-card-row">
        <span class="copilot-card-label">Toward</span>
        <span class="copilot-card-value">${esc(card.headsign)}</span>
      </div>` : ''}
      ${card.departureDelay !== null && card.departureDelay !== undefined ? `
      <div class="copilot-card-row">
        <span class="copilot-card-label">Departure delay</span>
        <span class="copilot-card-value">${esc(card.departureDelay)} min</span>
      </div>` : ''}
      ${card.originalArrival && card.updatedArrival ? `
      <div class="copilot-card-row">
        <span class="copilot-card-label">Original arrival</span>
        <span class="copilot-card-value">${esc(card.originalArrival)}</span>
      </div>
      <div class="copilot-card-row">
        <span class="copilot-card-label">Updated arrival</span>
        <span class="copilot-card-value">${esc(card.updatedArrival)}</span>
      </div>` : card.updatedArrival ? `
      <div class="copilot-card-row">
        <span class="copilot-card-label">Arrival</span>
        <span class="copilot-card-value">${esc(card.updatedArrival)}</span>
      </div>` : ''}
      ${card.arrivalDelay !== null && card.arrivalDelay !== undefined && card.arrivalDelay !== 0 ? `
      <div class="copilot-card-row">
        <span class="copilot-card-label">Arrival delay</span>
        <span class="copilot-card-value">${Math.abs(card.arrivalDelay)} min ${card.arrivalDelay > 0 ? 'later' : 'earlier'}</span>
      </div>` : ''}
      ${card.dataSource ? `<span class="copilot-card-badge ${esc(card.dataSource.toLowerCase())}">${esc(card.dataSource)}</span>` : ''}
    `;
  } else if (card.type === 'next-commute') {
    cardEl.innerHTML = `
      ${card.name ? `
      <div class="copilot-card-row">
        <span class="copilot-card-label">Commute</span>
        <span class="copilot-card-value">${esc(card.name)}</span>
      </div>` : ''}
      ${card.boardAt ? `
      <div class="copilot-card-row">
        <span class="copilot-card-label">Boards</span>
        <span class="copilot-card-value">${esc(card.boardAt)}${card.dayLabel ? ' · ' + esc(card.dayLabel) : ''}</span>
      </div>` : ''}
      ${card.dataSource ? `<span class="copilot-card-badge ${esc(card.dataSource.toLowerCase())}">${esc(card.dataSource)}</span>` : ''}
    `;
  }

  return cardEl;
}

function updateSuggestions(suggestions) {
  const suggestionsContainer = document.getElementById('copilot-suggestions');
  if (!suggestionsContainer) return;

  suggestionsContainer.textContent = '';

  suggestions.forEach(text => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'copilot-suggestion';
    chip.textContent = text;
    suggestionsContainer.appendChild(chip);
  });
}

init().catch(showFatalError);
