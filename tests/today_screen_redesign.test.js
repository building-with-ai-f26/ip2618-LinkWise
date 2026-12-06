// Phase 3 — Redesigned Today screen: deterministic tests for the new helper
// functions (sourceBadge, findReturnCommute, rideHomeHtml, arrivalSummaryHtml,
// buildTimelineHtml) against the REAL, unmodified docs/app/app.js (Node vm
// sandbox), using the existing mock/demo schedule fixtures.
//
// WHY THIS APPROACH: no real browser is available in this environment (see
// BUILD_5_PHASE2_REPORT.md). This verifies the real logic that drives the
// Today card's HTML, not actual visual rendering -- see the manual browser
// steps in the Phase 3 report for what still needs a human check.
//
// Run: node tests/today_screen_redesign.test.js

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const schedule = JSON.parse(fs.readFileSync(path.join(root, 'docs/app/data/mock_schedule.json'), 'utf8'));
const demoSchedule = JSON.parse(fs.readFileSync(path.join(root, 'docs/app/data/demo_schedule.json'), 'utf8'));
const appSrc = fs.readFileSync(path.join(root, 'docs/app/app.js'), 'utf8')
  + '\n;Object.assign(globalThis, { ScheduleService, calculateJourneyMetrics, commutePlan, selectLegDepartures, '
  + 'sourceBadge, findReturnCommute, rideHomeHtml, arrivalSummaryHtml, buildTimelineHtml, '
  + 'setCommutes: (a) => { commutes = a; }, getCommutes: () => commutes, commuteMode, journeyBreakdown, planArriveBy });';

const noop = () => {};
const fakeEl = () => ({
  innerHTML: '', className: '', style: {}, classList: { add: noop, remove: noop, contains: () => false },
  addEventListener: noop, querySelectorAll: () => [], querySelector: () => null,
  appendChild: noop, insertBefore: noop, scrollIntoView: noop, setAttribute: noop,
  getAttribute: () => null, closest: () => null, textContent: ''
});
const sandbox = {
  console,
  document: { getElementById: () => fakeEl(), querySelector: () => fakeEl(), createElement: () => fakeEl(), body: fakeEl() },
  localStorage: (() => { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } }; })(),
  setInterval: () => 0, clearInterval: noop, setTimeout: () => 0, clearTimeout: noop,
  TextDecoder: globalThis.TextDecoder, Buffer,
  fetch: async () => ({ ok: true, status: 200, json: async () => schedule }),
  Date, Math, JSON, Array, Object
};
sandbox.window = sandbox;
vm.createContext(sandbox);
vm.runInContext(appSrc, sandbox, { filename: 'app.js (today-screen tests)' });

const {
  ScheduleService, calculateJourneyMetrics, commutePlan, selectLegDepartures,
  sourceBadge, findReturnCommute, rideHomeHtml, arrivalSummaryHtml, buildTimelineHtml,
  setCommutes
} = sandbox;
ScheduleService.init(schedule);
ScheduleService.addScheduledDoc(demoSchedule);

let pass = 0, fail = 0;
function check(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  \u2713 ${name}`); }
  else { fail++; console.log(`  \u2717 ${name}${detail ? ' — ' + detail : ''}`); }
}

// Fixed reference day: Tuesday, Jan 14 2025 (getDay() === 2) -- the project's
// "Tuesday timetable foundation" reference day.
const tue = (h, m) => new Date(2025, 0, 14, h, m, 0);

// A privacy-safe fictional multi-leg morning commute (real mock serviceIds).
const morningCommute = {
  id: 'cmt_tue_morning',
  name: 'Fictional Morning Commute',
  scheduleMode: 'next_available',
  recurringDays: [1, 2, 3, 4, 5],
  legs: [
    { serviceId: 'hblr_port_imperial_to_hblr_hoboken', preferredTime: 'next' },
    { serviceId: 'path_hoboken_to_33rd', preferredTime: 'next' }
  ]
};

// Its structural reverse, for evening / "ride home" testing (exact reverse
// mock serviceIds: origin/destination stations mirror the morning commute).
const eveningCommute = {
  id: 'cmt_tue_evening',
  name: 'Fictional Evening Commute',
  scheduleMode: 'next_available',
  recurringDays: [1, 2, 3, 4, 5],
  legs: [
    { serviceId: 'path_9th_to_hoboken', preferredTime: 'next' },
    { serviceId: 'hblr_hoboken_to_hblr_port_imperial', preferredTime: 'next' }
  ]
};

// An arrive_by commute, with and without a saved walking-time estimate.
const arriveByNoWalk = {
  id: 'cmt_arrive_no_walk',
  name: 'Fictional Arrive-By (no walk)',
  scheduleMode: 'arrive_by',
  arrivalGoal: '09:00',
  arrivalBuffer: 10,
  walkMinutes: 0,
  destinationLabel: 'Destination',
  recurringDays: [1, 2, 3, 4, 5],
  legs: [
    { serviceId: 'hblr_port_imperial_to_hblr_hoboken', preferredTime: 'next' },
    { serviceId: 'path_hoboken_to_33rd', preferredTime: 'next' }
  ]
};
const arriveByWithWalk = Object.assign({}, arriveByNoWalk, { id: 'cmt_arrive_walk', walkMinutes: 10 });

console.log('\n=== Phase 3: Today screen redesign — helper function tests ===\n');

console.log('Test 1: Tuesday morning journey — full timeline + chronology');
{
  setCommutes([morningCommute]);
  const now = tue(7, 0);
  const metrics = calculateJourneyMetrics(morningCommute, 0, now);
  check('metrics computed for the Tuesday morning journey', !!metrics);
  check('has full chained data (both legs)', metrics && metrics.hasFullData === true);
  check('journey chronology: second leg departs AFTER first leg arrives', metrics.secondDep.getTime() >= metrics.firstArr.getTime());
  check('journey chronology: final arrival is after the first departure', metrics.finalArr.getTime() > metrics.firstDep.getTime());

  const timeline = buildTimelineHtml(morningCommute, metrics, 'Destination');
  check('timeline renders both legs', (timeline.match(/jp-row/g) || []).length >= 3); // 2 legs + 1 transfer row minimum
  check('timeline includes a transfer row', timeline.includes('Transfer'));
  check('timeline never includes a literal "undefined" (no missing-data leak)', !timeline.includes('undefined'));
}

console.log('\nTest 2: Tuesday evening journey — structural reverse of the morning commute');
{
  setCommutes([morningCommute, eveningCommute]);
  const now = tue(17, 0);
  const metrics = calculateJourneyMetrics(eveningCommute, 0, now);
  check('metrics computed for the Tuesday evening journey', !!metrics);
  check('evening journey is also chronologically valid', metrics.hasFullData ? metrics.secondDep.getTime() >= metrics.firstArr.getTime() : true);
}

console.log('\nTest 3: Transfer feasibility + buffer in the timeline');
{
  setCommutes([morningCommute]);
  const now = tue(7, 0);
  const metrics = calculateJourneyMetrics(morningCommute, 0, now);
  check('transferMin respects the minimum transfer buffer', metrics.transferMin >= sandbox.MIN_TRANSFER_BUFFER_MIN || metrics.transferMin >= 4);
  const timeline = buildTimelineHtml(morningCommute, metrics, 'Destination');
  check('timeline transfer row shows the actual computed wait, not a hardcoded value', timeline.includes(String(metrics.transferMin) + ' min'));
}

console.log('\nTest 4: Arrival buffer (arrive_by, walking time saved) — honest "N min to spare"');
{
  setCommutes([arriveByWithWalk]);
  const now = tue(7, 0);
  const metrics = calculateJourneyMetrics(arriveByWithWalk, 0, now);
  check('metrics computed for arrive_by with walk time', !!metrics);
  check('arrival is NOT station-only when a walking estimate is saved', metrics.arrivalIsStationOnly === false);
  const html = arrivalSummaryHtml(metrics);
  check('arrival summary shows "Arrive destination"', html.includes('Arrive destination'));
  check('arrival summary states a spare/late minute figure derived from the real breakdown', html.includes(String(Math.abs(metrics.breakdown.arriveEarlyMin))));
}

console.log('\nTest 5: Station-only arrival labeling (no walking estimate / non-arrive_by mode)');
{
  setCommutes([arriveByNoWalk]);
  let now = tue(7, 0);
  let metrics = calculateJourneyMetrics(arriveByNoWalk, 0, now);
  check('arrive_by with walkMinutes=0 is explicitly station-only', metrics.arrivalIsStationOnly === true);
  let html = arrivalSummaryHtml(metrics);
  check('labeled "Station arrival", never a false destination claim', html.includes('Station arrival'));
  check('never claims "N min to spare" against an unverified final-destination deadline', !html.includes('to spare'));

  setCommutes([morningCommute]);
  now = tue(7, 0);
  metrics = calculateJourneyMetrics(morningCommute, 0, now);
  check('fixed/next_available mode is always station-only (no destination-arrival concept)', metrics.arrivalIsStationOnly === true);
  html = arrivalSummaryHtml(metrics);
  check('next_available arrival summary is also labeled "Station arrival"', html.includes('Station arrival'));
}

console.log('\nTest 6: Walking-time handling — never invents a duration');
{
  setCommutes([arriveByNoWalk]);
  const metrics0 = calculateJourneyMetrics(arriveByNoWalk, 0, tue(7, 0));
  const timeline0 = buildTimelineHtml(arriveByNoWalk, metrics0, 'Destination');
  check('walk row honestly says "none entered" when walkMinutes=0', timeline0.includes('none entered'));
  check('walk row never shows a fabricated non-zero minute figure when none was saved', !/Walk to[^<]*<\/span><span class="jp-time">\d+ min/.test(timeline0));

  setCommutes([arriveByWithWalk]);
  const metrics10 = calculateJourneyMetrics(arriveByWithWalk, 0, tue(7, 0));
  const timeline10 = buildTimelineHtml(arriveByWithWalk, metrics10, 'Destination');
  check('walk row shows the RIDER\'S OWN saved 10-minute estimate', timeline10.includes('10 min'));
}

console.log('\nTest 7: Missing / partial data never crashes and never invents a time');
{
  // activeLegIndex > 0 -> calculateJourneyMetrics returns null by contract.
  setCommutes([morningCommute]);
  const metricsLeg2 = calculateJourneyMetrics(morningCommute, 1, tue(7, 0));
  check('no full-journey metrics once boarded past leg 1 (by design)', metricsLeg2 === null);
  check('arrivalSummaryHtml tolerates null metrics (no crash, no output)', arrivalSummaryHtml(null) === '');
  check('buildTimelineHtml tolerates null metrics (no crash, no output)', buildTimelineHtml(morningCommute, null, 'Destination') === '');

  // A commute whose first leg has no feasible plan at all (infeasible arrive_by).
  const impossible = Object.assign({}, arriveByNoWalk, { id: 'cmt_impossible', arrivalGoal: '00:01', arrivalBuffer: 500 });
  setCommutes([impossible]);
  const metricsImpossible = calculateJourneyMetrics(impossible, 0, tue(7, 0));
  check('an infeasible arrive_by plan yields no fabricated metrics', metricsImpossible === null);
}

console.log('\nTest 8: Saved-commute compatibility — legacy shape (no scheduleMode) still works');
{
  const legacyCommute = {
    id: 'cmt_legacy',
    name: 'Legacy Saved Commute',
    recurringDays: [1, 2, 3, 4, 5],
    legs: [
      { serviceId: 'hblr_port_imperial_to_hblr_hoboken', preferredTime: 'next' },
      { serviceId: 'path_hoboken_to_33rd', preferredTime: 'next' }
    ]
  }; // no scheduleMode -- commuteMode() must infer legacy behavior
  setCommutes([legacyCommute]);
  const mode = sandbox.commuteMode(legacyCommute);
  check('legacy commute (no scheduleMode) infers next_available', mode === 'next_available');
  const metrics = calculateJourneyMetrics(legacyCommute, 0, tue(7, 0));
  check('legacy commute still produces full metrics (no crash, no data loss)', !!metrics && metrics.hasFullData === true);
  const timeline = buildTimelineHtml(legacyCommute, metrics, 'Destination');
  check('legacy commute timeline renders without errors', timeline.includes('jp-row'));
}

console.log('\nTest 9: "Ride home" — only shown for a real, structurally-reverse saved commute');
{
  // Exact reverse single-leg pair available in the mock dataset (Port Imperial
  // <-> Hoboken Terminal), so this is a genuine structural match, not a guess.
  const singleMorning = { id: 'cmt_single_morning', name: 'Fictional Single-Leg Morning', recurringDays: [1,2,3,4,5], legs: [{ serviceId: 'hblr_port_imperial_to_hblr_hoboken', preferredTime: 'next' }] };
  const singleEvening = { id: 'cmt_single_evening', name: 'Fictional Single-Leg Evening', recurringDays: [1,2,3,4,5], legs: [{ serviceId: 'hblr_hoboken_to_hblr_port_imperial', preferredTime: 'next' }] };

  // 9a: a genuine reverse pair exists -> Ride home is rendered with REAL data.
  setCommutes([singleMorning, singleEvening]);
  const html = rideHomeHtml(singleMorning, tue(7, 30));
  check('Ride home section is rendered when a structural reverse commute is saved', html.includes('Ride home'));
  check('Ride home shows the saved return commute\'s own name', html.includes('Fictional Single-Leg Evening'));
  check('Ride home never says "undefined"', !html.includes('undefined'));

  const ret = findReturnCommute(singleMorning, tue(7, 30));
  check('findReturnCommute finds the real reverse-route commute', ret && ret.id === 'cmt_single_evening');

  // 9b: no reverse commute saved -> omitted entirely, no placeholder.
  setCommutes([singleMorning]);
  const htmlNone = rideHomeHtml(singleMorning, tue(7, 30));
  check('Ride home is OMITTED (empty string) when no reverse commute is saved -- no placeholder', htmlNone === '');
  check('findReturnCommute returns null when no reverse commute exists', findReturnCommute(singleMorning, tue(7, 30)) === null);

  // 9c: demo-only commutes never count as a real saved return commute.
  const demoReverse = Object.assign({}, singleEvening, { id: 'cmt_demo_reverse', demo: true });
  setCommutes([singleMorning, demoReverse]);
  check('a DEMO commute is never treated as a real saved "ride home"', findReturnCommute(singleMorning, tue(7, 30)) === null);

  // 9d: the ORIGINAL two-leg morning/evening commutes (Tests 1-2) are NOT an
  // exact structural reverse of each other in the mock dataset (the PATH leg
  // has no symmetric reverse service), so Ride home must be correctly omitted
  // rather than guessing a near-match.
  setCommutes([morningCommute, eveningCommute]);
  check('an inexact/asymmetric route pair is correctly NOT treated as a reverse commute', findReturnCommute(morningCommute, tue(7, 0)) === null);

  // 9e (Phase 3 final data correction, Issue 2): the EVENING leg itself must
  // NEVER offer "Ride home" pointing back at the earlier, outbound morning
  // leg -- you're already riding home.
  setCommutes([singleMorning, singleEvening]);
  check('the evening/inbound leg does not recommend the earlier morning/outbound leg as "Ride home"', findReturnCommute(singleEvening, tue(17, 0)) === null);
  check('rideHomeHtml is correctly empty when viewing the evening/inbound leg', rideHomeHtml(singleEvening, tue(17, 0)) === '');
}

console.log('\nTest 10: Honest source labeling (sourceBadge) — LIVE / SCHEDULED / DEMO / MOCK');
{
  const mockBadge = sourceBadge({ serviceId: 'hblr_port_imperial_to_hblr_hoboken' });
  check('MOCK leg (mock-only service id) is never mislabeled', mockBadge.key === 'mock' || mockBadge.key === 'demo');
  const demoBadge = sourceBadge({ serviceId: 'path_hoboken_to_path_33rd' });
  check('a service only present in the DEMO dataset is labeled DEMO', demoBadge.key === 'demo', demoBadge.key);
  const liveBadge = sourceBadge({ serviceId: 'mta_times_sq_1_downtown' });
  check('the MTA live service is labeled LIVE', liveBadge.key === 'live', liveBadge.key);
  check('badge pill never claims "On time" (no unverified operational claim)', !mockBadge.pill.includes('On time') && !demoBadge.pill.includes('On time') && !liveBadge.pill.includes('On time'));
}

console.log('\n============================================================');
console.log(`Total: ${pass + fail} tests | ${pass} passed | ${fail} failed`);
console.log('============================================================\n');
process.exit(fail === 0 ? 0 : 1);
