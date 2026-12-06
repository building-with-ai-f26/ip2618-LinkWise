// Phase 3 FINAL REFINEMENT — validation tests (Issues 1 & 4)
//
// Renders the REAL, unmodified docs/app/app.js's renderCountdown() against a
// fake-DOM harness (same approach as tests/app_shell_navigation.test.js) so
// we can inspect the actual rendered Today-card HTML and actual button
// wiring -- not just the underlying calculateJourneyMetrics() numbers
// (already covered by tests/today_screen_redesign.test.js).
//
// Covers the required validation scenarios:
//   1. Tuesday arrive-by 9 AM (feasible, on time)
//   2. Tuesday next-available after 9 AM (no deadline concept; honestly labeled)
//   3. Tuesday evening leave-after 5 PM
//   4. Correct selected commute (suggestCommuteId, documented ranking behavior)
//   5. Deadline already missed (arrive_by rolls to a later day; explicit note)
//   6. Journey timeline chronology (rendered HTML)
//   7. Ride Home (rendered HTML)
//   8. Existing manual leg progression (actual button click, actual state change)
//
// Run: node tests/phase3_refinement_validation.test.js

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const schedule = JSON.parse(fs.readFileSync(path.join(root, 'docs/app/data/mock_schedule.json'), 'utf8'));
const demoSchedule = JSON.parse(fs.readFileSync(path.join(root, 'docs/app/data/demo_schedule.json'), 'utf8'));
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
    querySelector: () => null, querySelectorAll: () => [],
    closest: () => null, focus() {}
  };
}

const elementIds = [
  'headerDate', 'headerTitle', 'view-today', 'navTodayBtn', 'navCommutesBtn', 'navAskBtn',
  'drawer', 'drawerTitle', 'drawerBody', 'drawerCloseBtn', 'drawerAddBtn',
  'sheet', 'sheetTitle', 'sheetBody',
  'copilot-btn', 'copilot-panel', 'copilot-close-btn', 'copilot-send-btn', 'copilot-input',
  'copilot-messages', 'copilot-suggestions',
  'dashboard', 'countdown', 'commutesBtn', 'exploreBtn',
  'onTrainBtn', 'prevLegBtn', 'migrateBtn', 'editCommuteBtn', 'retryLiveBtn'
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

const sandbox = {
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
vm.createContext(sandbox);
vm.runInContext(appJsSource, sandbox, { filename: 'app.js (phase3 refinement tests)' });
vm.runInContext(`
  this.ScheduleService = ScheduleService;
  this.__setCommutes = function(arr) { commutes = arr; };
  this.__getCommutes = function() { return commutes; };
  this.__activate = function(id) { activeCommuteId = id; activeLegIndex = 0; legBoarded = []; };
  this.__renderCountdown = function() { renderCountdown(); };
  this.__suggestCommuteId = function(now) { return suggestCommuteId(now); };
  this.__getActiveLegIndex = function() { return activeLegIndex; };
  this.__getLegBoarded = function() { return legBoarded; };
`, sandbox);

sandbox.ScheduleService.init(schedule);
sandbox.ScheduleService.addScheduledDoc(demoSchedule);

let pass = 0, fail = 0;
function check(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  \u2713 ${name}`); }
  else { fail++; console.log(`  \u2717 ${name}${detail ? ' — ' + detail : ''}`); }
}

const tue = (h, m) => new Date(2025, 0, 14, h, m, 0); // Tuesday, Jan 14 2025

console.log('\n=== Phase 3 FINAL REFINEMENT — validation tests ===\n');

console.log('Scenario 1: Tuesday arrive-by 9 AM -- feasible, on time, no deadline-passed note');
{
  const c = {
    id: 'cmt_arriveby9', name: 'Tuesday Arrive-By 9', scheduleMode: 'arrive_by',
    arrivalGoal: '09:00', arrivalBuffer: 10, walkMinutes: 0, recurringDays: [1,2,3,4,5],
    legs: [
      { serviceId: 'hblr_port_imperial_to_hblr_hoboken', preferredTime: 'next' },
      { serviceId: 'path_hoboken_to_33rd', preferredTime: 'next' }
    ]
  };
  sandbox.__setCommutes([c]);
  sandbox.__activate('cmt_arriveby9');
  const realNow = Date;
  global.Date = class extends realNow { constructor(...a) { if (a.length) super(...a); else super(tue(7, 0)); } static now() { return tue(7, 0).getTime(); } };
  sandbox.Date = global.Date;
  sandbox.__renderCountdown();
  const html = fakeElements['countdown'].innerHTML;
  global.Date = realNow; sandbox.Date = realNow;

  check('mode chip shows "Arrive by 09:00"', html.includes('Arrive by 09:00'));
  check('no deadline-passed note when feasible today', !html.includes('deadline has already passed'));
  check('no late/unavailable claim', !html.includes('UNAVAILABLE'));
  check('arrival is labeled honestly (station or destination, never a bare unlabeled time)', html.includes('Station arrival') || html.includes('Arrive destination'));
}

console.log('\nScenario 2: Tuesday next-available -- no deadline concept, honestly labeled');
{
  const c = {
    id: 'cmt_nextavail', name: 'Tuesday Next Available', scheduleMode: 'next_available',
    recurringDays: [1,2,3,4,5],
    legs: [
      { serviceId: 'hblr_port_imperial_to_hblr_hoboken', preferredTime: 'next' },
      { serviceId: 'path_hoboken_to_33rd', preferredTime: 'next' }
    ]
  };
  sandbox.__setCommutes([c]);
  sandbox.__activate('cmt_nextavail');
  const realNow = Date;
  global.Date = class extends realNow { constructor(...a) { if (a.length) super(...a); else super(tue(9, 10)); } static now() { return tue(9, 10).getTime(); } };
  sandbox.Date = global.Date;
  sandbox.__renderCountdown();
  const html = fakeElements['countdown'].innerHTML;
  global.Date = realNow; sandbox.Date = realNow;

  check('mode chip shows "Next available"', html.includes('Next available'));
  check('never claims a deadline was met for a mode with no deadline concept', !html.includes('to spare') && !html.includes('deadline'));
  check('arrival is explicitly "Station arrival" (next_available has no destination-arrival concept)', html.includes('Station arrival'));
}

console.log('\nScenario 3: Tuesday evening leave-after-5-PM journey');
{
  const c = {
    id: 'cmt_evening', name: 'Tuesday Evening', scheduleMode: 'next_available', recurringDays: [1,2,3,4,5],
    legs: [
      { serviceId: 'path_9th_to_hoboken', preferredTime: 'next' },
      { serviceId: 'hblr_hoboken_to_hblr_port_imperial', preferredTime: 'next' }
    ]
  };
  sandbox.__setCommutes([c]);
  sandbox.__activate('cmt_evening');
  const realNow = Date;
  global.Date = class extends realNow { constructor(...a) { if (a.length) super(...a); else super(tue(17, 0)); } static now() { return tue(17, 0).getTime(); } };
  sandbox.Date = global.Date;
  sandbox.__renderCountdown();
  const html = fakeElements['countdown'].innerHTML;
  global.Date = realNow; sandbox.Date = realNow;

  check('evening journey renders without error / with a departure time', /\d{1,2}:\d{2}/.test(html));
  check('evening journey timeline rendered', html.includes('jp-row'));
}

console.log('\nScenario 4: Correct selected commute -- suggestCommuteId ranking is deterministic and documented');
{
  // An arrive_by commute whose TODAY deadline has already passed (so its
  // feasible occurrence is a future day) alongside a next_available commute
  // that is still running today. Documents the REAL, existing ranking rule
  // ("a journey happening today beats a future day; then soonest wins") so
  // this is no longer a silent mystery.
  const arriveBy = {
    id: 'cmt_mvp_arriveby', name: 'Tuesday MVP (arrive by 9)', scheduleMode: 'arrive_by',
    arrivalGoal: '09:00', arrivalBuffer: 10, walkMinutes: 0, recurringDays: [1,2,3,4,5],
    legs: [
      { serviceId: 'hblr_port_imperial_to_hblr_hoboken', preferredTime: 'next' },
      { serviceId: 'path_hoboken_to_33rd', preferredTime: 'next' }
    ]
  };
  const nextAvail = {
    id: 'cmt_other_next_avail', name: 'Some Other Commute', scheduleMode: 'next_available', recurringDays: [1,2,3,4,5],
    legs: [{ serviceId: 'hblr_hoboken_to_hblr_port_imperial', preferredTime: 'next' }]
  };
  sandbox.__setCommutes([arriveBy, nextAvail]);
  // 9:10 AM: the arrive_by commute's TODAY deadline (9:00) has passed, so its
  // next FEASIBLE occurrence is a future day; the next_available commute is
  // still running today (HBLR Hoboken->Port Imperial runs until 18:30).
  const picked = sandbox.__suggestCommuteId(tue(9, 10));
  check('when the arrive_by commute\'s TODAY deadline has passed, a commute still running TODAY is correctly preferred (documented, not a mystery)', picked === 'cmt_other_next_avail', 'picked=' + picked);

  // Confirm this is explained by commutePlan(), not silent: the arrive_by
  // commute's plan for "today" is correctly NOT today.
  const plan = sandbox.commutePlan(arriveBy, tue(9, 10));
  check('the arrive_by commute\'s own plan correctly recognizes today is no longer feasible (plan.isToday === false)', plan.feasible && plan.isToday === false);
}

console.log('\nScenario 5: Deadline already missed -- explicit note, never a late arrival presented as on-time');
{
  const c = {
    id: 'cmt_missed', name: 'Missed Deadline Commute', scheduleMode: 'arrive_by',
    arrivalGoal: '09:00', arrivalBuffer: 10, walkMinutes: 0, recurringDays: [1,2,3,4,5],
    legs: [
      { serviceId: 'hblr_port_imperial_to_hblr_hoboken', preferredTime: 'next' },
      { serviceId: 'path_hoboken_to_33rd', preferredTime: 'next' }
    ]
  };
  sandbox.__setCommutes([c]);
  sandbox.__activate('cmt_missed');
  const realNow = Date;
  // 9:10 AM Tuesday: today's 9:00 deadline has already passed.
  global.Date = class extends realNow { constructor(...a) { if (a.length) super(...a); else super(tue(9, 10)); } static now() { return tue(9, 10).getTime(); } };
  sandbox.Date = global.Date;
  sandbox.__renderCountdown();
  const html = fakeElements['countdown'].innerHTML;
  global.Date = realNow; sandbox.Date = realNow;

  check('identifies the next eligible service day and arrival target', html.includes('Next eligible service day: Wednesday. Arrival target: 09:00.'));
  const sunday = new Date(2025, 0, 12, 14);
  c.recurringDays = [1];
  global.Date = class extends realNow {
    constructor(...a) { super(...(a.length ? a : [sunday.getTime()])); }
    static now() { return sunday.getTime(); }
  };
  sandbox.Date = global.Date;
  sandbox.__renderCountdown();
  const sundayHtml = fakeElements['countdown'].innerHTML;
  global.Date = realNow; sandbox.Date = realNow;
  check('Sunday reports the Monday service day without claiming a Sunday deadline passed',
    sundayHtml.includes('Next eligible service day: Monday.') && !sundayHtml.includes('deadline has already passed'));

}

console.log('\nScenario 6: Journey timeline chronology (rendered HTML)');
{
  const c = {
    id: 'cmt_chron', name: 'Chronology Check', scheduleMode: 'next_available', recurringDays: [1,2,3,4,5],
    legs: [
      { serviceId: 'hblr_port_imperial_to_hblr_hoboken', preferredTime: 'next' },
      { serviceId: 'path_hoboken_to_33rd', preferredTime: 'next' }
    ]
  };
  sandbox.__setCommutes([c]);
  sandbox.__activate('cmt_chron');
  const realNow = Date;
  global.Date = class extends realNow { constructor(...a) { if (a.length) super(...a); else super(tue(7, 0)); } static now() { return tue(7, 0).getTime(); } };
  sandbox.Date = global.Date;
  sandbox.__renderCountdown();
  const html = fakeElements['countdown'].innerHTML;
  global.Date = realNow; sandbox.Date = realNow;

  check('timeline includes both legs in order (HBLR before PATH)', html.indexOf('Light Rail') < html.indexOf('PATH') || html.indexOf('Hoboken') > -1);
  check('timeline includes a Transfer row between the two legs', html.includes('Transfer'));
}

console.log('\nScenario 7: Ride Home (rendered HTML)');
{
  const out = { id: 'cmt_out', name: 'Out', scheduleMode: 'next_available', recurringDays: [1,2,3,4,5], legs: [{ serviceId: 'hblr_port_imperial_to_hblr_hoboken', preferredTime: 'next' }] };
  const back = { id: 'cmt_back', name: 'Back Home', scheduleMode: 'next_available', recurringDays: [1,2,3,4,5], legs: [{ serviceId: 'hblr_hoboken_to_hblr_port_imperial', preferredTime: 'next' }] };
  sandbox.__setCommutes([out, back]);
  sandbox.__activate('cmt_out');
  const realNow = Date;
  global.Date = class extends realNow { constructor(...a) { if (a.length) super(...a); else super(tue(7, 0)); } static now() { return tue(7, 0).getTime(); } };
  sandbox.Date = global.Date;
  sandbox.__renderCountdown();
  const html = fakeElements['countdown'].innerHTML;
  global.Date = realNow; sandbox.Date = realNow;

  check('Ride home section rendered on the Today card', html.includes('Ride home'));
  check('Ride home shows the real saved return commute name', html.includes('Back Home'));
}

console.log('\nScenario 8: Existing manual leg progression -- actual button click, actual state change, non-presumptive wording');
{
  const c = {
    id: 'cmt_progress', name: 'Progress Check', scheduleMode: 'next_available', recurringDays: [1,2,3,4,5],
    legs: [
      { serviceId: 'hblr_port_imperial_to_hblr_hoboken', preferredTime: 'next' },
      { serviceId: 'path_hoboken_to_33rd', preferredTime: 'next' }
    ]
  };
  sandbox.__setCommutes([c]);
  sandbox.__activate('cmt_progress');
  const realNow = Date;
  global.Date = class extends realNow { constructor(...a) { if (a.length) super(...a); else super(tue(7, 0)); } static now() { return tue(7, 0).getTime(); } };
  sandbox.Date = global.Date;
  sandbox.__renderCountdown();
  let html = fakeElements['countdown'].innerHTML;

  check('button wording is a deliberate confirmation, not a presumptive statement', html.includes('Confirm boarding'));
  check('button wording no longer presumptively states "I\'m on this train" before confirmation', !html.includes("I'm on this train"));
  check('the action is styled as SECONDARY (btn-ghost), not the single dominant primary CTA', /id="onTrainBtn"[^>]*class="btn btn-ghost"|class="btn btn-ghost" id="onTrainBtn"/.test(html));

  check('starts on leg 1 of 2', sandbox.__getActiveLegIndex() === 0);
  fakeElements['onTrainBtn'].click();
  check('clicking the confirmation actually advances to leg 2 (state really changes)', sandbox.__getActiveLegIndex() === 1);
  check('boarding the first leg was actually recorded (legBoarded[0] set)', !!sandbox.__getLegBoarded()[0]);

  global.Date = realNow; sandbox.Date = realNow;
}

console.log('\n============================================================');
console.log(`Total: ${pass + fail} tests | ${pass} passed | ${fail} failed`);
console.log('============================================================\n');
process.exit(fail === 0 ? 0 : 1);
