// Phase 3 FINAL DATA CORRECTIONS — end-to-end validation tests
//
// Renders the REAL, unmodified docs/app/app.js's renderCountdown() (and
// underlying calculateJourneyMetrics()/findReturnCommute()/commutePlan())
// against a fake-DOM harness (same approach as
// tests/app_shell_navigation.test.js), using a commute shape matching the
// reviewed "Evening Home" screenshot (PATH 9th St -> Hoboken, MOCK, fixed
// 5:12 PM departure, then HBLR Hoboken -> Port Imperial).
//
// Covers the required validation scenarios:
//   1. MOCK first departure is not reused as final arrival.
//   2. Two-leg journey with missing arrival information (all legs rendered).
//   3. Return-journey direction.
//   4. Return-journey recurrence and correct weekday.
//   5. Evening Home does not recommend a morning journey as Ride Home.
//   6. Tuesday-specific SCHEDULED journey remains valid.
//   7. Countdown labeling (survives a simulated 1-second tick).
//
// Run: node tests/phase3_data_corrections.test.js

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const schedule = JSON.parse(fs.readFileSync(path.join(root, 'docs/app/data/mock_schedule.json'), 'utf8'));
const demoSchedule = JSON.parse(fs.readFileSync(path.join(root, 'docs/app/data/demo_schedule.json'), 'utf8'));
const scheduledFixture = JSON.parse(fs.readFileSync(path.join(root, 'tests/fixtures/scheduled_corridor.synthetic.json'), 'utf8'));
const appJsPath = path.join(root, 'docs/app/app.js');
let appJsSource = fs.readFileSync(appJsPath, 'utf8');
const initCallPattern = /\ninit\(\)\.catch\(showFatalError\);\s*$/;
if (!initCallPattern.test(appJsSource)) {
  throw new Error('Expected trailing init() call not found -- app.js structure changed; update this harness.');
}
appJsSource = appJsSource.replace(initCallPattern, '\n');

function makeFakeElement(id) {
  const attrs = {};
  const listeners = {};
  return {
    id, _attrs: attrs, _listeners: listeners,
    classList: {
      _set: new Set(),
      add(c) { this._set.add(c); }, remove(c) { this._set.delete(c); },
      toggle(c, f) { if (f === undefined) { this._set.has(c) ? this._set.delete(c) : this._set.add(c); } else if (f) this._set.add(c); else this._set.delete(c); },
      contains(c) { return this._set.has(c); }
    },
    setAttribute(name, value) { attrs[name] = String(value); },
    getAttribute(name) { return Object.prototype.hasOwnProperty.call(attrs, name) ? attrs[name] : null; },
    addEventListener(evt, fn) { (listeners[evt] = listeners[evt] || []).push(fn); },
    removeEventListener() {},
    click() { (listeners['click'] || []).forEach(fn => fn({ target: this })); },
    style: {}, innerHTML: '', textContent: '', value: '',
    appendChild() {}, insertBefore() {},
    querySelector: () => null,
    querySelectorAll: () => [],
    closest: () => null,
    focus() {}
  };
}

const elementIds = [
  'headerDate', 'headerTitle', 'view-today', 'navTodayBtn', 'navCommutesBtn', 'navAskBtn',
  'drawer', 'drawerTitle', 'drawerBody', 'drawerCloseBtn', 'drawerAddBtn',
  'sheet', 'sheetTitle', 'sheetBody',
  'copilot-btn', 'copilot-panel', 'copilot-close-btn', 'copilot-send-btn', 'copilot-input',
  'copilot-messages', 'copilot-suggestions',
  'dashboard', 'countdown', 'commutesBtn', 'exploreBtn',
  'onTrainBtn', 'prevLegBtn', 'migrateBtn', 'editCommuteBtn', 'retryLiveBtn', 'cdTimer'
];
const fakeElements = {};
elementIds.forEach(id => { fakeElements[id] = makeFakeElement(id); });

function fakeDocument() {
  return {
    getElementById: (id) => fakeElements[id] || makeFakeElement(id),
    createElement: () => makeFakeElement('dynamic'),
    addEventListener() {},
    body: makeFakeElement('body')
  };
}

let capturedTick = null;
const sandbox = {
  console, Date, Math, JSON, Array, Object, String, Number, RegExp, Map, Set, Promise,
  TextDecoder: typeof TextDecoder !== 'undefined' ? TextDecoder : require('util').TextDecoder,
  Uint8Array,
  localStorage: (() => { const s = new Map(); return { getItem: k => s.has(k) ? s.get(k) : null, setItem: (k, v) => s.set(k, String(v)), removeItem: k => s.delete(k) }; })(),
  document: fakeDocument(),
  window: { posthog: undefined },
  fetch: async () => { throw new Error('fetch should not be called in this harness'); },
  posthog: undefined,
  setInterval: (fn) => { capturedTick = fn; return 1; },
  clearInterval: () => {}, setTimeout: () => 0, clearTimeout: () => {}
};
vm.createContext(sandbox);
vm.runInContext(appJsSource, sandbox, { filename: 'app.js (phase3 data-correction tests)' });
vm.runInContext(`
  this.ScheduleService = ScheduleService;
  this.__setCommutes = function(arr) { commutes = arr; };
  this.__activate = function(id) { activeCommuteId = id; activeLegIndex = 0; legBoarded = []; };
  this.__renderCountdown = function() { renderCountdown(); };
  this.__startTicking = function() { startTicking(); };
  this.__commutePlan = function(c, now) { return commutePlan(c, now); };
  this.__findReturnCommute = function(c, now) { return findReturnCommute(c, now); };
  this.__calcMetrics = function(c, i, now) { return calculateJourneyMetrics(c, i, now); };
  this.__countdownLabel = function(ms) { return countdownLabel(ms); };
`, sandbox);

sandbox.ScheduleService.init(schedule);
sandbox.ScheduleService.addScheduledDoc(demoSchedule);

// Scenario 6 needs the SCHEDULED test fixture, but it deliberately reuses
// some of the SAME service ids as mock_schedule.json/demo_schedule.json
// (by design, for interoperability tests elsewhere) with DIFFERENT trips --
// including a late-night/overnight (24:xx GTFS time) trip on
// 'hblr_port_imperial_to_hblr_hoboken' that would silently corrupt
// Scenarios 1-5's otherwise AM-only MOCK/DEMO data if loaded into the same
// shared ScheduleService. Give Scenario 6 its own, fully isolated sandbox
// instead of polluting the shared one.
function makeIsolatedSandbox() {
  const sb = {
    console, Date, Math, JSON, Array, Object, String, Number, RegExp, Map, Set, Promise,
    TextDecoder: typeof TextDecoder !== 'undefined' ? TextDecoder : require('util').TextDecoder,
    Uint8Array,
    localStorage: (() => { const s = new Map(); return { getItem: k => s.has(k) ? s.get(k) : null, setItem: (k, v) => s.set(k, String(v)), removeItem: k => s.delete(k) }; })(),
    document: fakeDocument(),
    window: { posthog: undefined },
    fetch: async () => { throw new Error('fetch should not be called in this harness'); },
    posthog: undefined,
    setInterval: () => 0, clearInterval: () => {}, setTimeout: () => 0, clearTimeout: () => {}
  };
  vm.createContext(sb);
  vm.runInContext(appJsSource, sb, { filename: 'app.js (phase3 isolated scenario 6)' });
  vm.runInContext(`
    this.ScheduleService = ScheduleService;
    this.__setCommutes = function(arr) { commutes = arr; };
    this.__commutePlan = function(c, now) { return commutePlan(c, now); };
    this.__calcMetrics = function(c, i, now) { return calculateJourneyMetrics(c, i, now); };
  `, sb);
  sb.ScheduleService.init(schedule);
  sb.ScheduleService.addScheduledDoc(scheduledFixture);
  return sb;
}

let pass = 0, fail = 0;
function check(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  \u2713 ${name}`); }
  else { fail++; console.log(`  \u2717 ${name}${detail ? ' — ' + detail : ''}`); }
}

const tue = (h, m) => new Date(2025, 0, 14, h, m, 0); // Tuesday, Jan 14 2025
const mon = (h, m) => new Date(2025, 0, 13, h, m, 0); // Monday, Jan 13 2025

console.log('\n=== Phase 3 FINAL DATA CORRECTIONS — end-to-end validation tests ===\n');

// The exact commute shape from the reviewed screenshot: "Evening Home",
// Fixed departure, MOCK PATH leg (9th St -> Hoboken, fixed 17:12), then HBLR
// (Hoboken -> Port Imperial, next available). Neither service has arrival
// times in the raw MOCK dataset (no demo/scheduled upgrade exists for either
// direction here).
const eveningHome = {
  id: 'cmt_evening_home', name: 'Evening Home', scheduleMode: 'fixed', recurringDays: [1, 2, 3, 4, 5],
  legs: [
    { serviceId: 'path_9th_to_hoboken', preferredTime: '17:12' },
    { serviceId: 'hblr_hoboken_to_hblr_port_imperial', preferredTime: 'next' }
  ]
};

console.log('Scenario 1 & 2: MOCK first departure is NOT reused as final arrival; all legs rendered');
{
  sandbox.__setCommutes([eveningHome]);
  sandbox.__activate('cmt_evening_home');
  const now = tue(17, 0);
  const metrics = sandbox.__calcMetrics(eveningHome, 0, now);

  check('metrics computed', !!metrics);
  check('first departure is the real 5:12 PM fixed time', metrics.firstDep.getHours() === 17 && metrics.firstDep.getMinutes() === 12);
  check('finalArr is NOT set to the first departure time (never substituted)', metrics.finalArr === null);
  check('metrics explicitly flags arrival as unavailable', metrics.arrivalUnavailable === true);
  check('reason names the missing schedule data (MOCK, no arrival times)', /MOCK/i.test(metrics.arrivalUnavailableReason || '') && /arrival/i.test(metrics.arrivalUnavailableReason || ''));
  check('metrics is NOT incorrectly marked as a single-leg journey', metrics.singleLeg !== true);
  check('ALL legs are present on the metrics object for rendering', Array.isArray(metrics.legs) && metrics.legs.length === 2);

  sandbox.Date = Date; // real render pass at the same moment
  const RealDate = Date;
  global.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(now); } static now() { return now.getTime(); } };
  sandbox.Date = global.Date;
  sandbox.__renderCountdown();
  const html = fakeElements['countdown'].innerHTML;
  global.Date = RealDate; sandbox.Date = RealDate;

  check('rendered card shows "Arrival unavailable", not a fabricated time', html.includes('Arrival unavailable'));
  check('rendered card explains which schedule info is missing', /MOCK/i.test(html));
  check('the departure time (5:12 PM) and an "Arrival unavailable" label are NOT the same displayed value', html.includes('5:12') && html.includes('Arrival unavailable'));
  check('timeline shows the FIRST leg (PATH)', html.includes('33rd Street \u2013 Hoboken') || html.includes('9th Street') || html.includes('PATH'));
  check('timeline shows the SECOND leg (HBLR) too -- not collapsed to one leg', html.includes('Light Rail') || html.includes('Port Imperial'));
  check('leg progress label is independent of the itinerary display (still "Leg 1 of 2")', html.includes('Leg 1 of 2'));
}

console.log('\nScenario 3: Return-journey DIRECTION (candidate must be the later, inbound leg)');
{
  const outbound = { id: 'cmt_outbound', name: 'To Work', recurringDays: [1,2,3,4,5], legs: [{ serviceId: 'hblr_port_imperial_to_hblr_hoboken', preferredTime: 'next' }] };
  const inbound = { id: 'cmt_inbound', name: 'Home', recurringDays: [1,2,3,4,5], legs: [{ serviceId: 'hblr_hoboken_to_hblr_port_imperial', preferredTime: 'next' }] };
  sandbox.__setCommutes([outbound, inbound]);
  const retFromOutbound = sandbox.__findReturnCommute(outbound, tue(7, 30));
  check('the EARLIER (outbound) leg correctly finds the LATER (inbound) leg as its return', retFromOutbound && retFromOutbound.id === 'cmt_inbound');
  const retFromInbound = sandbox.__findReturnCommute(inbound, tue(17, 0));
  check('the LATER (inbound) leg does NOT find the EARLIER (outbound) leg as a "return" (wrong direction)', retFromInbound === null);
}

console.log('\nScenario 4: Return-journey RECURRENCE and correct weekday (never a stale day\u2019s service)');
{
  // A Monday-only "to NYU" commute (matches the demo flagship's real shape)
  // alongside an Evening Home commute that runs Mon-Fri.
  const mondayToNYU = {
    id: 'cmt_monday_nyu', name: 'Monday to NYU', scheduleMode: 'arrive_by', arrivalGoal: '10:30',
    arrivalBuffer: 10, walkMinutes: 10, recurringDays: [1], // Monday ONLY
    legs: [
      { serviceId: 'hblr_port_imperial_to_hblr_hoboken', preferredTime: 'next' },
      { serviceId: 'path_hoboken_to_path_33rd', preferredTime: 'next' }
    ]
  };
  sandbox.__setCommutes([eveningHome, mondayToNYU]);
  const retOnTuesday = sandbox.__findReturnCommute(eveningHome, tue(17, 0));
  check('a Monday-only commute is never recommended as Ride Home on a Tuesday', retOnTuesday === null || retOnTuesday.id !== 'cmt_monday_nyu');
  // Sanity: on an actual Monday, at a time BEFORE the evening commute's own
  // departure, it still correctly does not matter here because direction
  // (Monday-to-NYU departs in the morning, before Evening Home's 5:12 PM) --
  // confirms the fix is about recurrence AND direction together, not one
  // check silently masking the other.
  const planMonday = sandbox.__commutePlan(mondayToNYU, mon(7, 0));
  check('(sanity) the Monday-only commute genuinely IS feasible/isToday on an actual Monday', planMonday.feasible === true && planMonday.isToday === true);
}

console.log('\nScenario 5: Evening Home does not recommend a morning journey as Ride Home');
{
  const morningToNYU = {
    id: 'cmt_morning_nyu', name: 'Morning to NYU', scheduleMode: 'arrive_by', arrivalGoal: '10:30',
    arrivalBuffer: 10, walkMinutes: 10, recurringDays: [1,2,3,4,5], // weekdays, so it DOES recur on Tuesday
    legs: [
      { serviceId: 'hblr_port_imperial_to_hblr_hoboken', preferredTime: 'next' },
      { serviceId: 'path_hoboken_to_path_33rd', preferredTime: 'next' }
    ]
  };
  sandbox.__setCommutes([eveningHome, morningToNYU]);
  sandbox.__activate('cmt_evening_home');
  const now = tue(17, 0);

  const ret = sandbox.__findReturnCommute(eveningHome, now);
  check('a same-day-recurring MORNING commute is still never offered as Ride Home from the EVENING commute (wrong direction)', ret === null);

  const RealDate = Date;
  global.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(now); } static now() { return now.getTime(); } };
  sandbox.Date = global.Date;
  sandbox.__renderCountdown();
  const html = fakeElements['countdown'].innerHTML;
  global.Date = RealDate; sandbox.Date = RealDate;

  check('rendered Today card for Evening Home has NO Ride Home section at all', !html.includes('Ride home'));
  check('rendered Today card never shows "Morning to NYU" as a Ride Home target', !html.includes('Ride home \u00b7 Morning to NYU'));
}

console.log('\nScenario 6: Tuesday-specific SCHEDULED journey remains valid');
{
  // Real SCHEDULED (non-MOCK) commute from the project's own test fixture,
  // recurring Mon-Fri, arrive_by 09:00 -- must still be correctly feasible
  // and isToday on an actual Tuesday after the commutePlan() fix.
  const isolated = makeIsolatedSandbox();
  const scheduledCommute = scheduledFixture.sampleCommutes.find(c => c.id === 'scheduled_morning_pi_9th');
  const plan = isolated.__commutePlan(scheduledCommute, tue(7, 0));
  check('the SCHEDULED Tuesday commute is feasible', plan.feasible === true);
  check('the SCHEDULED Tuesday commute is correctly recognized as happening TODAY (Tuesday)', plan.isToday === true);
  const metrics = isolated.__calcMetrics(scheduledCommute, 0, tue(7, 0));
  check('SCHEDULED Tuesday journey produces full, honest metrics (not "arrival unavailable")', metrics && metrics.hasFullData === true && !metrics.arrivalUnavailable);
  check('SCHEDULED Tuesday arrival is before its 09:00 target (never late)', metrics.finalArr.getHours() < 9 || (metrics.finalArr.getHours() === 9 && metrics.finalArr.getMinutes() === 0));
}

console.log('\nScenario 7: Countdown labeling (clear label, survives a simulated 1-second tick)');
{
  sandbox.__setCommutes([eveningHome]);
  sandbox.__activate('cmt_evening_home');
  const now = tue(17, 0);
  const RealDate = Date;
  global.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(now); } static now() { return now.getTime(); } };
  sandbox.Date = global.Date;

  sandbox.__renderCountdown();
  let html = fakeElements['countdown'].innerHTML;
  check('countdown is clearly labeled on first render', html.includes('Time until departure'));
  check('countdown is NOT a bare, unlabeled digit string', !/aria-live="polite">\d{1,2}:\d{2}(:\d{2})?</.test(html));

  sandbox.__startTicking();
  check('startTicking() registered a tick callback', typeof capturedTick === 'function');
  // Simulate one 1-second tick (the exact bug: this used to strip the label).
  capturedTick();
  const timerText = fakeElements['cdTimer'].textContent;
  check('after a simulated tick, the countdown STILL carries its label (root bug fixed)', timerText.includes('Time until departure'));
  check('the tick writes the SAME shared countdownLabel() format as the full render (can never drift apart again)', /^Time until departure \u00b7 \d/.test(timerText));

  global.Date = RealDate; sandbox.Date = RealDate;
}

console.log('\n============================================================');
console.log(`Total: ${pass + fail} tests | ${pass} passed | ${fail} failed`);
console.log('============================================================\n');
process.exit(fail === 0 ? 0 : 1);
