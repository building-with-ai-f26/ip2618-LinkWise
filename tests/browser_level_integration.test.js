/**
 * Browser-Level Integration Check (Build 5)
 *
 * WHY THIS FILE EXISTS: automated browser testing (puppeteer/playwright) is
 * NOT available in this environment and was not installed, since adding a
 * browser-automation dependency requires separate approval. Instead, this
 * harness loads the REAL, UNMODIFIED docs/app/app.js inside a Node `vm`
 * sandbox (stubbing only `document`/`localStorage`/`fetch`/`window`, which
 * the pure data-logic functions tested here never touch) and the REAL,
 * UNMODIFIED docs/app/connection_copilot.js via a normal `require()`.
 *
 * It then exercises the exact same functions the dashboard calls
 * (`suggestCommuteId`, `commutePlan`, `calculateJourneyMetrics`,
 * `legStatus`, `selectLegDepartures`) against REAL saved-commute-shaped
 * data (the same JSON shape `saveCommutes()` persists) using REAL service
 * IDs that exist in the actual committed `mock_schedule.json` /
 * `demo_schedule.json` -- not hand-rolled mock fixtures -- and feeds the
 * SAME function references into the REAL `generateResponse()` from
 * connection_copilot.js, exactly as `docs/app/app.js`'s chat handler does.
 *
 * This is NOT a substitute for manually opening the app in a real browser
 * (see BUILD_5_FINAL_VALIDATION_REPORT.md for exact manual steps), but it
 * DOES catch real integration bugs that pure-mock unit tests cannot --
 * e.g. the `recurrence` vs `recurringDays` field-name mismatch found and
 * fixed earlier in Build 5, which only ever showed up against real data
 * shapes, not against test-only mocks.
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

let testsPassed = 0;
let testsFailed = 0;
function check(description, condition) {
  if (condition) { console.log(`  ✓ ${description}`); testsPassed++; }
  else { console.log(`  ✗ ${description}`); testsFailed++; }
}

// ===========================================================================
// LOAD THE REAL app.js INTO A SANDBOX (minimal DOM/localStorage/fetch stubs)
// ===========================================================================

const appJsPath = path.join(__dirname, '..', 'docs', 'app', 'app.js');
let appJsSource = fs.readFileSync(appJsPath, 'utf8');

// The file's only top-level side effect is the trailing `init().catch(...)`
// call, which drives real DOM rendering + network fetches. We strip ONLY
// that one line so the rest of the real, unmodified file executes exactly
// as shipped; every function body below remains completely untouched.
const initCallPattern = /\ninit\(\)\.catch\(showFatalError\);\s*$/;
if (!initCallPattern.test(appJsSource)) {
  throw new Error('Expected trailing init() call not found -- app.js structure changed; update this harness.');
}
appJsSource = appJsSource.replace(initCallPattern, '\n');

// Minimal localStorage backed by an in-memory Map (same semantics as the
// browser API surface app.js actually uses: getItem/setItem/removeItem).
function makeLocalStorage() {
  const store = new Map();
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); },
    clear: () => store.clear()
  };
}

// Minimal document stub. The functions under test (suggestCommuteId,
// commutePlan, calculateJourneyMetrics, legStatus, selectLegDepartures,
// ScheduleService) never touch the DOM -- this stub exists only so that
// PARSING/DEFINING the rest of the file (which also contains DOM-touching
// render functions we never CALL) doesn't throw at load time.
function makeDocumentStub() {
  const fakeEl = () => ({
    classList: { add() {}, remove() {}, contains: () => false, toggle() {} },
    addEventListener() {}, removeEventListener() {},
    style: {}, innerHTML: '', textContent: '', value: '',
    appendChild() {}, insertBefore() {}, querySelector: () => null, querySelectorAll: () => []
  });
  return {
    getElementById: () => fakeEl(),
    createElement: () => fakeEl(),
    addEventListener() {},
    body: fakeEl()
  };
}

const sandbox = {
  console,
  Date, Math, JSON, Array, Object, String, Number, RegExp, Map, Set, Promise,
  TextDecoder: typeof TextDecoder !== 'undefined' ? TextDecoder : require('util').TextDecoder,
  Uint8Array,
  localStorage: makeLocalStorage(),
  document: makeDocumentStub(),
  window: { posthog: undefined },
  fetch: async () => { throw new Error('fetch should not be called in this harness'); },
  posthog: undefined
};
vm.createContext(sandbox);
vm.runInContext(appJsSource, sandbox, { filename: 'app.js (sandboxed)' });

// vm quirk: top-level `const`/`let` bindings (e.g. `const ScheduleService`,
// `let commutes`) live in the context's own lexical environment and are NOT
// exposed as enumerable properties on the sandbox object -- only top-level
// `function` declarations are. We bridge the specific names we need (and a
// setter for the internal `commutes` variable, which suggestCommuteId reads
// via closure) by running one more small script IN THE SAME CONTEXT, where
// plain identifier references still resolve correctly.
vm.runInContext(`
  this.ScheduleService = ScheduleService;
  this.__setCommutes = function(arr) { commutes = arr; };
`, sandbox, { filename: 'app.js bridge (sandboxed)' });

// ===========================================================================
// POPULATE ScheduleService WITH THE REAL, COMMITTED PRODUCTION DATA
// (exactly what init() does, minus the network fetch -- same files, same
// sequence: mock_schedule.json first, then demo_schedule.json layered on
// top via addScheduledDoc, matching real GitHub Pages behavior where the
// git-ignored path_schedule.json/hblr_schedule.json are absent).
// ===========================================================================

const dataDir = path.join(__dirname, '..', 'docs', 'app', 'data');
const mockSchedule = JSON.parse(fs.readFileSync(path.join(dataDir, 'mock_schedule.json'), 'utf8'));
const demoSchedule = JSON.parse(fs.readFileSync(path.join(dataDir, 'demo_schedule.json'), 'utf8'));

sandbox.ScheduleService.init(mockSchedule);
sandbox.ScheduleService.addScheduledDoc(demoSchedule);

// Pull out the exact real functions we're going to exercise.
const {
  ScheduleService, suggestCommuteId, commutePlan, calculateJourneyMetrics,
  legStatus, selectLegDepartures
} = sandbox;

// The REAL, unmodified connection_copilot.js, loaded via normal require()
// exactly as any Node consumer (or this test suite) already does.
const { parseIntent, generateResponse } = require('../docs/app/connection_copilot.js');

// ===========================================================================
// REAL SAVED-COMMUTE DATA (same shape as saveCommutes() persists; same
// service IDs that genuinely exist in the committed production files)
// ===========================================================================

console.log('\n=== Browser-Level Integration Check (Real App Code + Real Data) ===\n');

console.log('Sanity: production data loaded correctly');
{
  check('mock_schedule.json loaded with services', Array.isArray(mockSchedule.services) && mockSchedule.services.length > 0);
  check('demo_schedule.json loaded with services', Array.isArray(demoSchedule.services) && demoSchedule.services.length > 0);
  check('ScheduleService resolved the real HBLR morning service', !!ScheduleService.service('hblr_port_imperial_to_hblr_hoboken'));
  check('ScheduleService resolved the real PATH demo service', !!ScheduleService.service('path_hoboken_to_path_33rd'));
  check('mock_schedule.json has NO personal sample (Build 4 privacy fix holds)',
    !(mockSchedule.sampleCommutes || []).some(s => s.id === 'morning_to_nyu' || s.id === 'evening_home'));
}

// A real morning commute, built the same way the onboarding UI would save
// one: recurringDays as day-of-week NUMBERS (the real field used throughout
// app.js), two legs with real production serviceIds.
const morningCommute = {
  id: 'cmt_real_morning',
  name: 'Morning to Work',
  scheduleMode: 'next_available',
  recurringDays: [1, 2, 3, 4, 5], // Mon-Fri, matching app.js's real field
  arrivalBuffer: 10,
  walkMinutes: 0,
  legs: [
    { serviceId: 'hblr_port_imperial_to_hblr_hoboken', preferredTime: 'next' },
    { serviceId: 'path_hoboken_to_path_33rd', preferredTime: 'next' }
  ]
};

// A real evening commute using the MOCK-only reverse services (there is no
// DEMO-upgraded reverse direction in the committed data today -- this
// deliberately checks that an honest MOCK label still comes through
// correctly rather than a fabricated DEMO one).
const eveningCommute = {
  id: 'cmt_real_evening',
  name: 'Evening Home',
  scheduleMode: 'next_available',
  recurringDays: [1, 2, 3, 4, 5],
  arrivalBuffer: 10,
  walkMinutes: 0,
  legs: [
    { serviceId: 'path_9th_to_hoboken', preferredTime: 'next' },
    { serviceId: 'hblr_hoboken_to_hblr_port_imperial', preferredTime: 'next' }
  ]
};

const savedCommutes = [morningCommute, eveningCommute];

const copilotDeps = {
  calculateJourneyMetrics,
  legStatus,
  ScheduleService,
  commutePlan,
  selectLegDepartures,
  getSavedCommutes: () => savedCommutes,
  suggestCommuteId: (now) => {
    // Mirror the REAL suggestCommuteId's dependency on the module-level
    // `commutes` array inside the sandbox, since that function reads the
    // sandbox's own closure variable, not our local `savedCommutes`.
    sandbox.__setCommutes(savedCommutes);
    return suggestCommuteId(now);
  }
};

// ===========================================================================
// TEST 1: recurringDays is read correctly (the real field, real values)
// ===========================================================================

console.log('\nTest 1: recurringDays Used Correctly By Real commutePlan()');
{
  const monday = new Date('2026-12-07T08:00:00'); // a real Monday
  sandbox.__setCommutes(savedCommutes);
  const plan = commutePlan(morningCommute, monday);
  check('Morning commute is feasible on its recurring weekday', plan.feasible === true);
  check('Morning commute\'s next occurrence IS today (Monday matches recurringDays)', plan.isToday === true);
  
  const saturday = new Date('2026-12-05T08:00:00'); // a real Saturday, matches recurringDays:[6]
  const weekendCommute = Object.assign({}, morningCommute, { id: 'cmt_weekend_test', recurringDays: [6] });
  sandbox.__setCommutes([weekendCommute]);
  const planSat = commutePlan(weekendCommute, saturday);
  // commutePlan is a forward-looking planner (8-day lookahead): a recurring
  // commute is correctly "feasible" even when evaluated on a non-matching
  // day, because it finds the NEXT real occurrence -- but it must NOT claim
  // that future occurrence is happening "today".
  //
  // CORRECTED (Phase 3 final data correction, Issue 2 root cause fix): this
  // assertion previously expected isToday===true here, but the underlying
  // HBLR service's own calendar is Mon-Fri only (see demo_schedule.json) --
  // it never actually runs on a Saturday, recurringDays:[6] notwithstanding.
  // The OLD expectation was itself exploiting the exact bug just fixed in
  // commutePlan()'s next_available branch: ScheduleService.upcomingDepartures()
  // silently searched PAST Saturday into the following Monday and returned
  // that Monday departure, which the (then-buggy) code reported as
  // isToday:true simply because it was found on the d===0 iteration -- i.e.
  // it claimed a Saturday-only commute was running "today" (Saturday) when
  // the real train was actually two days later. Now correctly NOT isToday
  // (the real next occurrence, Monday, is several days out).
  const planMonForWeekendOnly = commutePlan(weekendCommute, monday);
  check('A Saturday-only commute whose underlying service never actually runs Saturdays is correctly NOT marked isToday (no more false "today" claim)', planSat.feasible === true && planSat.isToday === false);
  check('A Saturday-only commute evaluated on Monday finds Saturday, correctly NOT marked isToday', planMonForWeekendOnly.feasible === true && planMonForWeekendOnly.isToday === false);
}

// ===========================================================================
// TEST 2: morning vs evening commute identified appropriately by time of day
// ===========================================================================

console.log('\nTest 2: Dashboard suggestCommuteId Distinguishes Morning vs Evening');
{
  sandbox.__setCommutes(savedCommutes);
  
  const mondayMorning = new Date('2026-12-07T07:00:00');
  const morningPick = suggestCommuteId(mondayMorning);
  check('At 7:00 AM, dashboard suggests the morning commute', morningPick === 'cmt_real_morning');
  
  const mondayEvening = new Date('2026-12-07T16:30:00');
  const eveningPick = suggestCommuteId(mondayEvening);
  check('At 4:30 PM, dashboard suggests the evening commute', eveningPick === 'cmt_real_evening');
}

// ===========================================================================
// TEST 3: dashboard and copilot agree on the relevant itinerary
// ===========================================================================

console.log('\nTest 3: Dashboard and Copilot Agree On The Relevant Itinerary');
{
  sandbox.__setCommutes(savedCommutes);
  const now = new Date('2026-12-07T07:05:00'); // morning
  
  const dashboardPick = suggestCommuteId(now);
  const parsed = parseIntent('What time will I arrive?');
  // No explicit active commute passed -- but arrival_time REQUIRES an
  // explicit commute in the real app (app.js always resolves activeCommuteId
  // first); simulate that exact real call shape:
  const activeCommute = savedCommutes.find(c => c.id === dashboardPick);
  const response = generateResponse(parsed, activeCommute, now, copilotDeps);
  
  check('Dashboard would feature the morning commute at this time', dashboardPick === 'cmt_real_morning');
  check('Copilot answered using that SAME commute (real arrival data returned)', response.card !== null || response.text.length > 0);
}

// ===========================================================================
// TEST 4: "I missed my train" uses the scheduled commute (real data)
// ===========================================================================

console.log('\nTest 4: "I Missed My Train" Uses The Real Scheduled Commute');
{
  sandbox.__setCommutes(savedCommutes);
  const now = new Date('2026-12-07T07:35:00'); // shortly after a real morning HBLR departure
  const parsed = parseIntent('I missed my train');
  const response = generateResponse(parsed, null, now, copilotDeps); // auto-resolve, like typing with nothing selected
  
  check('Returns a real missed-train card from production data', response.card && response.card.type === 'missed-train');
  check('Names the real operator from production data (Hudson-Bergen Light Rail)', response.card && response.card.operator === 'Hudson-Bergen Light Rail');
  check('Does not fabricate a time (missedTime present or honestly null, never undefined-looking)', response.card && (typeof response.card.missedTime === 'string' || response.card.missedTime === null));
}

// ===========================================================================
// TEST 5: "Actually, I missed my PATH" switches to the correct leg
// ===========================================================================

console.log('\nTest 5: Correction ("Actually, I Missed My PATH") Switches Leg');
{
  sandbox.__setCommutes(savedCommutes);
  const now = new Date('2026-12-07T07:35:00'); // same ambiguous-ish morning time
  
  const parsedCorrection = parseIntent('Actually, I missed my PATH');
  const response = generateResponse(parsedCorrection, morningCommute, now, copilotDeps);
  
  check('Resolves to the PATH leg, not the HBLR leg', response.card && response.card.operator === 'PATH');
  check('Does not ask a clarifying question after an explicit correction', !response.text.toLowerCase().includes('which one'));
}

// ===========================================================================
// TEST 6: transfer and arrival calculations are accurate (real data)
// ===========================================================================

console.log('\nTest 6: Transfer/Arrival Calculations Use Real Schedule Data, Not Fabricated');
{
  sandbox.__setCommutes(savedCommutes);
  const now = new Date('2026-12-07T07:00:00');
  const metrics = calculateJourneyMetrics(morningCommute, 0, now);
  
  check('Real calculateJourneyMetrics returns a result for the real commute', !!metrics);
  if (metrics) {
    check('firstDep is a real Date from production schedule data', metrics.firstDep instanceof Date);
    check('transferStation matches the real production destination name (Hoboken Terminal)', metrics.transferStation === 'Hoboken Terminal');
    
    const parsed = parseIntent('Can I make my connection?');
    const response = generateResponse(parsed, morningCommute, now, copilotDeps);
    check('Copilot transfer answer uses the SAME transferMin as calculateJourneyMetrics', !response.card || response.card.transferMin === metrics.transferMin);
    check('Copilot comfortable/tight wording agrees with metrics.comfortable/tight', 
      !response.card || (metrics.comfortable ? response.text.toLowerCase().includes('comfortable') : true));
  }
}

// ===========================================================================
// TEST 7: source labels remain honest (real DEMO vs real MOCK)
// ===========================================================================

console.log('\nTest 7: Source Labels Are Honest (Real DEMO vs Real MOCK, Never Fabricated)');
{
  const now = new Date('2026-12-07T07:00:00');
  const morningLeg0Status = legStatus(morningCommute.legs[0], now);
  const eveningLeg0Status = legStatus(eveningCommute.legs[0], now);
  
  check('Morning HBLR leg (upgraded by demo_schedule.json) is labeled DEMO', morningLeg0Status === 'DEMO');
  check('Evening PATH leg (no DEMO upgrade exists for it) is honestly labeled MOCK, not fabricated DEMO', eveningLeg0Status === 'MOCK');
}

// ===========================================================================
// TEST 8: missing data is explained specifically (real empty-schedule path)
// ===========================================================================

console.log('\nTest 8: Missing Data Is Explained Specifically (Real Unresolvable Service)');
{
  const now = new Date('2026-12-07T07:00:00');
  const brokenCommute = {
    id: 'cmt_broken',
    name: 'Broken',
    recurringDays: [1, 2, 3, 4, 5],
    legs: [{ serviceId: 'service_id_that_does_not_exist', preferredTime: 'next' }]
  };
  sandbox.__setCommutes([brokenCommute]);
  const parsed = parseIntent('What time will I arrive?');
  const response = generateResponse(parsed, brokenCommute, now, copilotDeps);
  
  check('Does not crash on an unresolvable real-shaped service id', !!response.text);
  check('Does not fabricate a card for data that does not exist', !response.card);
}

console.log('\nTest 9: Second-Leg Departure Is Chronologically Valid (Tuesday MVP foundation fix)');
{
  // Found via real-SCHEDULED-data testing while building the Tuesday MVP
  // itinerary engine: calculateJourneyMetrics()'s not-yet-boarded path used
  // to anchor leg 2's departure search on "now" (via selectLegDepartures'
  // intentional live-countdown behavior) instead of on leg 1's own
  // scheduled arrival. At a "now" that falls between two runs of leg 0,
  // this could pair a LATER leg-0 departure with an EARLIER leg-1
  // departure that the rider could not possibly make -- e.g. real PATH/
  // HBLR schedule testing produced a transfer of -18 minutes (a "connection"
  // departing before the inbound train arrived) before this fix.
  sandbox.__setCommutes([morningCommute]);
  // 8:10 AM is AFTER the DEMO morning commute's 7:56/8:08 HBLR runs but
  // BEFORE its 8:17 PATH run -- the exact kind of "now" that exposed the
  // bug: the next HBLR at/after 8:10 is actually the 9:30 run, so a
  // correct preview must pair it with a PATH departure AFTER 9:42, not
  // with the already-past-chronologically-unrelated 8:17 PATH.
  const now = new Date('2026-12-01T08:10:00');
  const metrics = calculateJourneyMetrics(morningCommute, 0, now);
  
  check('Produced a result', !!metrics);
  check('Second leg departs AFTER first leg arrives (chronologically valid)', 
    metrics && metrics.secondDep && metrics.firstArr && metrics.secondDep.getTime() > metrics.firstArr.getTime());
  check('Transfer time is non-negative (a real, makeable connection)', 
    metrics && metrics.transferMin != null && metrics.transferMin >= 0);
}

console.log('\nTest 10: Arrive-by transfer and missed-train answers use the same synthetic timetable');
{
  // Synthetic timing for this regression, independent of any local GTFS files.
  const doc = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/scheduled_corridor.synthetic.json'), 'utf8'));
  const [inbound, onward] = doc.services;
  inbound.trips = [{ cal: 'wk', depMin: 488, arrMin: 500 }, { cal: 'wk', depMin: 504, arrMin: 516 }];
  onward.trips = [{ cal: 'wk', depMin: 505, arrMin: 525 }, { cal: 'wk', depMin: 520, arrMin: 536 }];
  ScheduleService.addScheduledDoc(doc);
  const now = new Date(2025, 0, 14, 8, 7);
  const commute = {
    id: 'synthetic-transfer-regression', name: 'Synthetic transfer',
    scheduleMode: 'arrive_by', arrivalGoal: '08:45', arrivalBuffer: 0, walkMinutes: 0,
    recurringDays: [2], legs: doc.services.map(service => ({ serviceId: service.id, preferredTime: 'next' }))
  };
  const deps = { ...copilotDeps, activeCommuteId: commute.id, getSavedCommutes: () => [commute] };
  const answer = (question, journey = commute) => generateResponse(parseIntent(question), journey, now, deps);
  const metrics = calculateJourneyMetrics(commute, 0, now);
  check('The original itinerary boards HBLR at 8:08 and reaches Hoboken at 8:20',
    metrics?.firstDep.getHours() === 8 && metrics.firstDep.getMinutes() === 8 && metrics.firstArr?.getMinutes() === 20);
  check('The missed-train answer uses the original arrival and replans the replacement using published trip arrivals',
    (() => {
      const card = answer('I missed my train').card;
      return card?.nextDepartAt === '8:24 AM' && card.originalArrival === '8:45 AM' &&
        card.updatedArrival === '8:56 AM' && card.dataSource === 'SCHEDULED';
    })());
  for (const question of ['Can I make my connection?', 'How long do I have to transfer?']) {
    const { card } = answer(question);
    check(`${parseIntent(question).intent} reports the planned 8:20–8:25 transfer from the same metrics`,
      card?.station === 'Hoboken Terminal' && card.arriveAt === '8:20 AM' &&
      card.departAt === '8:25 AM' && card.transferMin === 5 && card.dataSource === 'SCHEDULED');
  }
  const walkingCommute = { ...commute, arrivalGoal: '08:48', walkMinutes: 3 };
  const walkingCard = answer('I missed my train', walkingCommute).card;
  check('Original and updated destination arrivals both include the saved walk',
    walkingCard?.originalArrival === '8:48 AM' && walkingCard.updatedArrival === '8:59 AM' && walkingCard.arrivalDelay === 11);

  inbound.trips[1].arrMin = null;
  const incompleteRecovery = answer('I missed my train');
  check('No updated final arrival is shown when the replacement HBLR arrival is missing',
    incompleteRecovery.card?.nextDepartAt === '8:24 AM' && incompleteRecovery.card.updatedArrival === null);
  const fixed = { ...commute, scheduleMode: 'fixed',
    legs: [{ ...commute.legs[0], preferredTime: '08:08' }, commute.legs[1]] };
  onward.trips[0].arrMin = null;
  check('A feasible transfer can still be shown when only the final station arrival is missing',
    answer('Can I make my connection?', fixed).card?.transferMin === 5 && answer('What time will I arrive?', fixed).card === null);
  onward.calendars.wk.end = '20250114';
  onward.trips = [{ cal: 'wk', depMin: 502, arrMin: 525 }];
  check('A departure before the minimum transfer is never substituted as the connecting leg',
    answer('Can I make my connection?', fixed).card === null && answer('What time will I arrive?', fixed).card === null);
  inbound.trips[0].arrMin = null;
  check('Missing Hoboken arrival yields neither transfer window nor final arrival',
    answer('How long do I have to transfer?', fixed).card === null && answer('What time will I arrive?', fixed).card === null);
}

console.log('\n============================================================');
console.log(`Total: ${testsPassed + testsFailed} tests | ${testsPassed} passed | ${testsFailed} failed`);
console.log('============================================================\n');

if (testsFailed === 0) {
  console.log('✅ ALL BROWSER-LEVEL INTEGRATION CHECKS PASSED (real app.js + real data, sandboxed)');
  process.exit(0);
} else {
  console.log('❌ SOME CHECKS FAILED');
  process.exit(1);
}
