/**
 * Connection Copilot Tests (Build 5)
 * 
 * Tests the deterministic intent parser and response generator
 * for LinkWise's conversational assistant.
 */

const { parseIntent, generateResponse, INTENT_PATTERNS } = require('../docs/app/connection_copilot.js');

// Test configuration
let pass = 0;
let fail = 0;
// The default fixtures describe a weekday trip, including when run on weekends.
const weekdayNow = new Date('2026-12-01T07:59:00');

function check(label, condition) {
  if (condition) {
    console.log(`  ✓ ${label}`);
    pass++;
  } else {
    console.log(`  ✗ ${label}`);
    fail++;
  }
}

// ===========================================================================
// MOCK DEPENDENCIES
// ===========================================================================

// Mock calculateJourneyMetrics
function mockCalculateJourneyMetrics(commute, activeLegIndex, now) {
  if (!commute) return null;
  
  // Single-leg commute
  if (commute.legs.length === 1) {
    return {
      mode: 'fixed',
      firstDep: new Date('2026-12-01T08:00:00'),
      finalArr: new Date('2026-12-01T08:25:00'),
      totalMin: 25,
      hasFullData: true
    };
  }
  
  // Multi-leg commute
  return {
    mode: 'arrive_by',
    firstDep: new Date('2026-12-01T08:00:00'),
    firstArr: new Date('2026-12-01T08:15:00'),
    transferStation: 'Hoboken',
    secondDep: new Date('2026-12-01T08:22:00'),
    finalArr: new Date('2026-12-01T08:40:00'),
    totalMin: 40,
    transferMin: 7,
    comfortable: true,
    tight: false,
    hasFullData: true
  };
}

// Mock legStatus
function mockLegStatus(leg, now) {
  if (leg.serviceId === 'live_123') return 'LIVE';
  if (leg.serviceId === 'demo_nj') return 'DEMO';
  if (leg.serviceId === 'scheduled_path') return 'SCHEDULED';
  return 'MOCK';
}

// Mock ScheduleService
const mockScheduleService = {
  upcomingDepartures: (serviceId, boardTime, options) => {
    const departures = [
      { when: new Date('2026-12-01T08:00:00'), headsign: 'Exchange Place' },
      { when: new Date('2026-12-01T08:10:00'), headsign: 'Exchange Place' },
      { when: new Date('2026-12-01T08:20:00'), headsign: 'Exchange Place' }
    ];
    return departures;
  },
  // Minimal onwardDepartures matching app.js's real semantics: anchor on
  // (prevArrival + minBufferMin), reuse upcomingDepartures, never return a
  // departure before the real minimum transfer buffer has elapsed.
  onwardDepartures: function(serviceId, prevArrival, opts) {
    const o = opts || {};
    const minBufferMin = o.minBufferMin == null ? 4 : o.minBufferMin;
    if (!prevArrival) return [];
    const anchor = new Date(prevArrival.getTime() + minBufferMin * 60000);
    return this.upcomingDepartures(serviceId, anchor, o)
      .map(function(d) { return Object.assign({}, d, { transferWindowMin: Math.round((d.when - prevArrival) / 60000) }); });
  },
  describeService: (serviceId) => {
    return {
      operatorName: 'HBLR',
      originName: 'Port Imperial',
      destinationName: 'Hoboken'
    };
  }
};

// Mock commutes
const mockCommuteSingleLeg = {
  id: 'cmt_single',
  name: 'Single Leg Test',
  legs: [
    { serviceId: 'demo_nj', station: 'Port Imperial' }
  ]
};

const mockCommuteMultiLeg = {
  id: 'cmt_multi',
  name: 'Multi Leg Test',
  legs: [
    { serviceId: 'demo_nj', station: 'Port Imperial' },
    { serviceId: 'scheduled_path', station: 'Hoboken' }
  ]
};

// Mock commutePlan
function mockCommutePlan(commute, now) {
  return {
    feasible: true,
    board: new Date('2026-12-01T08:00:00') // Mock planned departure
  };
}

// Mock selectLegDepartures
function mockSelectLegDepartures(commute, legIndex, now) {
  return {
    deps: mockScheduleService.upcomingDepartures(commute.legs[legIndex].serviceId, now, {}),
    transfer: null,
    plan: null
  };
}

const mockDeps = {
  calculateJourneyMetrics: mockCalculateJourneyMetrics,
  legStatus: mockLegStatus,
  ScheduleService: mockScheduleService,
  commutePlan: mockCommutePlan,
  selectLegDepartures: mockSelectLegDepartures
};

// ===========================================================================
// INTENT PARSING TESTS
// ===========================================================================

console.log('\\n=== Intent Parsing Tests ===\\n');

console.log('Transfer Feasibility Intent:');
check('Matches \"can i make my connection\"', parseIntent('can i make my connection').intent === 'transfer_feasibility');
check('Matches \"will i make my path\"', parseIntent('will i make my path').intent === 'transfer_feasibility');
check('Matches \"is my connection tight\"', parseIntent('is my connection tight').intent === 'transfer_feasibility');
check('Matches \"do i have enough time for transfer\"', parseIntent('do i have enough time for transfer').intent === 'transfer_feasibility');
check('Matches \"transfer possible\"', parseIntent('transfer possible').intent === 'transfer_feasibility');
check('Case insensitive', parseIntent('CAN I MAKE MY CONNECTION').intent === 'transfer_feasibility');

console.log('\\nMissed Train Intent:');
check('Matches \"i missed my train\"', parseIntent('i missed my train').intent === 'missed_train');
check('Matches \"missed my light rail\"', parseIntent('missed my light rail').intent === 'missed_train');
check('Matches "whats the next train"', parseIntent("what's the next train").intent === 'missed_train');
check('Matches \"when is next departure\"', parseIntent('when is next departure').intent === 'missed_train');
check('Matches \"alternative\"', parseIntent('alternative').intent === 'missed_train');

console.log('\\nArrival Time Intent:');
check('Matches \"what time will i arrive\"', parseIntent('what time will i arrive').intent === 'arrival_time');
check('Matches \"when do i arrive\"', parseIntent('when do i arrive').intent === 'arrival_time');
check('Matches \"arrival time\"', parseIntent('arrival time').intent === 'arrival_time');
check('Matches \"eta\"', parseIntent('eta').intent === 'arrival_time');
check('Matches \"how long is the trip\"', parseIntent('how long is the trip').intent === 'arrival_time');
check('Matches \"total duration\"', parseIntent('total duration').intent === 'arrival_time');

console.log('\\nTransfer Buffer Intent:');
check('Matches \"how much time do i have\"', parseIntent('how much time do i have').intent === 'transfer_buffer');
check('Matches \"how long until\"', parseIntent('how long until').intent === 'transfer_buffer');
check('Matches \"transfer time\"', parseIntent('transfer time').intent === 'transfer_buffer');
check('Matches \"how long at the transfer\"', parseIntent('how long at the transfer').intent === 'transfer_buffer');
check('Matches \"buffer\"', parseIntent('buffer').intent === 'transfer_buffer');

console.log('\\nPlatform Info Intent:');
check('Matches \"what track\"', parseIntent('what track').intent === 'platform_info');
check('Matches \"which platform\"', parseIntent('which platform').intent === 'platform_info');
check('Matches \"where does my train leave\"', parseIntent('where does my train leave').intent === 'platform_info');
check('Matches \"platform number\"', parseIntent('platform number').intent === 'platform_info');

console.log('\\nHelp Intent:');
check('Matches \"help\"', parseIntent('help').intent === 'help');
check('Matches \"what can you do\"', parseIntent('what can you do').intent === 'help');
check('Matches \"how does this work\"', parseIntent('how does this work').intent === 'help');

console.log('\\nUnknown Intent:');
check('Returns unknown for gibberish', parseIntent('asdfghjkl').intent === 'unknown');
check('Returns unknown for empty string', parseIntent('').intent === 'unknown');
check('Returns unknown for unmatched query', parseIntent('tell me a joke').intent === 'unknown');

// ===========================================================================
// RESPONSE GENERATION TESTS
// ===========================================================================

console.log('\\n=== Response Generation Tests ===\\n');

console.log('Transfer Feasibility Responses:');
{
  const parsed = { intent: 'transfer_feasibility' };
  const response = generateResponse(parsed, mockCommuteMultiLeg, weekdayNow, mockDeps);
  
  check('Returns text response', !!response.text);
  check('Includes transfer time in minutes', response.text.includes('7 minutes'));
  check('Includes transfer station', response.text.includes('Hoboken'));
  check('Returns transfer card', response.card && response.card.type === 'transfer');
  check('Card has station', response.card.station === 'Hoboken');
  check('Card has transferMin', response.card.transferMin === 7);
  check('Card has feasibility', !!response.card.feasibility);
  check('Provides suggestions', response.suggestions && response.suggestions.length > 0);
}

console.log('\\nTransfer Feasibility - Single Leg:');
{
  const parsed = { intent: 'transfer_feasibility' };
  const response = generateResponse(parsed, mockCommuteSingleLeg, weekdayNow, mockDeps);
  
  check('Explains no transfer needed', response.text.toLowerCase().includes('single'));
  check('No card for single leg', !response.card);
}

console.log("\nMissed Train Responses (Multi-Leg with Context):");
{
  const parsed = { intent: "missed_train" };
  const response = generateResponse(parsed, mockCommuteMultiLeg, weekdayNow, mockDeps);
  
  check("Returns text response", !!response.text);
  // With context-aware logic, may either auto-infer (with assumption) or ask for clarification
  const hasAssumption = response.text.toLowerCase().includes("assuming");
  const asksClarification = response.text.toLowerCase().includes("which train");
  check("Either assumes or asks for clarification", hasAssumption || asksClarification);
  check("Provides suggestions", response.suggestions && response.suggestions.length > 0);
}

console.log("\nMissed Train Responses (Single-Leg):");
{
  const parsed = { intent: "missed_train" };
  const response = generateResponse(parsed, mockCommuteSingleLeg, weekdayNow, mockDeps);
  
  check("Returns text response (single-leg)", !!response.text);
  check("Shows missed train info (single-leg)", response.text.toLowerCase().includes("missed"));
  check("Returns missed-train card (single-leg)", response.card && response.card.type === "missed-train");
  check("Card has station (single-leg)", !!response.card.station);
  check("Card has nextDepartAt (single-leg)", !!response.card.nextDepartAt);
  check("Provides suggestions (single-leg)", response.suggestions && response.suggestions.length > 0);
}
console.log('\\nArrival Time Responses:');
{
  const parsed = { intent: 'arrival_time' };
  const response = generateResponse(parsed, mockCommuteMultiLeg, weekdayNow, mockDeps);
  
  check('Returns text response', !!response.text);
  check('Includes arrival time', response.text.includes('8:40 AM'));
  check('Includes total time', response.text.includes('40 minutes'));
  check('Returns arrival card', response.card && response.card.type === 'arrival');
  check('Card has arriveAt', !!response.card.arriveAt);
  check('Card has totalMin', response.card.totalMin === 40);
  check('Provides suggestions', response.suggestions && response.suggestions.length > 0);
}

console.log('\\nTransfer Buffer Responses:');
{
  const parsed = { intent: 'transfer_buffer' };
  const response = generateResponse(parsed, mockCommuteMultiLeg, weekdayNow, mockDeps);
  
  check('Returns text response', !!response.text);
  check('Includes transfer time', response.text.includes('7 minutes'));
  check('Includes transfer station', response.text.includes('Hoboken'));
  check('Returns transfer card', response.card && response.card.type === 'transfer');
  check('Provides suggestions', response.suggestions && response.suggestions.length > 0);
}

console.log('\\nPlatform Info Responses:');
{
  const parsed = { intent: 'platform_info' };
  const response = generateResponse(parsed, mockCommuteMultiLeg, weekdayNow, mockDeps);
  
  check('Explains unavailability', response.text.toLowerCase().includes('not available') || response.text.toLowerCase().includes("aren't available"));
  check('No card for unavailable info', !response.card);
  check('Provides alternative suggestions', response.suggestions && response.suggestions.length > 0);
}

console.log('\\nHelp Responses:');
{
  const parsed = { intent: 'help' };
  const response = generateResponse(parsed, mockCommuteMultiLeg, weekdayNow, mockDeps);
  
  check('Returns helpful text', !!response.text);
  check('Includes example questions', response.text.includes('connection') || response.text.includes('arrive'));
  check('Provides suggestions', response.suggestions && response.suggestions.length > 0);
}

console.log('\\nUnknown Responses:');
{
  const parsed = { intent: 'unknown' };
  const response = generateResponse(parsed, mockCommuteMultiLeg, weekdayNow, mockDeps);
  
  check('Returns polite unclear message', !!response.text);
  check('Provides helpful suggestions', response.suggestions && response.suggestions.length > 0);
}

console.log('\\nNo Active Commute:');
{
  const parsed = { intent: 'transfer_feasibility' };
  const response = generateResponse(parsed, null, weekdayNow, mockDeps);
  
  check('Explains no commute selected', response.text.toLowerCase().includes('commute'));
  check('No card when no commute', !response.card);
}

// ===========================================================================
// DATA LABELING TESTS
// ===========================================================================

console.log('\\n=== Data Labeling Tests ===\\n');

console.log('Data Source Labels:');
{
  const liveCommute = {
    legs: [{ serviceId: 'live_123', station: 'Times Square' }]
  };
  const demoCommute = {
    legs: [{ serviceId: 'demo_nj', station: 'Port Imperial' }]
  };
  const scheduledCommute = {
    legs: [{ serviceId: 'scheduled_path', station: 'Hoboken' }]
  };
  
  const parsed = { intent: 'arrival_time' };
  
  const liveResponse = generateResponse(parsed, liveCommute, weekdayNow, mockDeps);
  check('LIVE label for live service', liveResponse.card && liveResponse.card.dataSource === 'LIVE');
  
  const demoResponse = generateResponse(parsed, demoCommute, weekdayNow, mockDeps);
  check('DEMO label for demo service', demoResponse.card && demoResponse.card.dataSource === 'DEMO');
  
  const scheduledResponse = generateResponse(parsed, scheduledCommute, weekdayNow, mockDeps);
  check('SCHEDULED label for scheduled service', scheduledResponse.card && scheduledResponse.card.dataSource === 'SCHEDULED');
}

// ===========================================================================
// EDGE CASES
// ===========================================================================

console.log('\\n=== Edge Case Tests ===\\n');

console.log('Missing Data Handling:');
{
  // Mock commute with incomplete metrics
  const incompleteMetricsMock = (commute, activeLegIndex, now) => null;
  const incompleteDeps = { ...mockDeps, calculateJourneyMetrics: incompleteMetricsMock };
  
  const parsed = { intent: 'transfer_feasibility' };
  const response = generateResponse(parsed, mockCommuteMultiLeg, weekdayNow, incompleteDeps);
  
  check('Handles null metrics gracefully', !!response.text);
  check('Explains unavailability', response.text.toLowerCase().includes("can't calculate") || response.text.toLowerCase().includes("don't have"));
  check('No card when metrics unavailable', !response.card);
}

console.log('\\nEmpty/Invalid Input:');
{
  check('Handles null input', parseIntent(null).intent === 'unknown');
  check('Handles undefined input', parseIntent(undefined).intent === 'unknown');
  check('Handles number input', parseIntent(123).intent === 'unknown');
  check('Handles object input', parseIntent({}).intent === 'unknown');
}

console.log('\\nNatural Variations:');
{
  check('Handles \"Can I catch my PATH\"', parseIntent('can i catch my path').intent === 'transfer_feasibility');
  check('Handles \"will i get there\"', parseIntent('will i get there').intent === 'arrival_time');
  check('Handles \"i miss my hblr\"', parseIntent('i miss my hblr').intent === 'missed_train');
  check('Handles \"how long between trains\"', parseIntent('how long between trains').intent === 'transfer_buffer');
}

// ===========================================================================
// DASHBOARD/CHAT CORRECTNESS REGRESSION TESTS
// (Build 5 priority-3 fixes: must agree with dashboard, no fabricated data,
// zero-minute transfer is not mistaken for missing data)
// ===========================================================================

console.log('\nDashboard Agreement -- comfortable/tight flags:');
{
  const depsComfortable = Object.assign({}, mockDeps, {
    calculateJourneyMetrics: function() {
      return {
        firstArr: new Date('2026-01-01T08:00:00'),
        secondDep: new Date('2026-01-01T08:08:00'),
        transferMin: 8,
        transferStation: 'Hoboken',
        comfortable: true,
        tight: false
      };
    }
  });
  const r1 = generateResponse({ intent: 'transfer_feasibility' }, mockCommuteMultiLeg, weekdayNow, depsComfortable);
  check('Agrees with dashboard: comfortable=true -> comfortable wording', r1.text.toLowerCase().includes('comfortable'));
  check('Card feasibility reflects comfortable', r1.card && r1.card.feasibility === 'Yes, comfortable');
  
  const depsTight = Object.assign({}, mockDeps, {
    calculateJourneyMetrics: function() {
      return {
        firstArr: new Date('2026-01-01T08:00:00'),
        secondDep: new Date('2026-01-01T08:05:00'),
        transferMin: 5,
        transferStation: 'Hoboken',
        comfortable: false,
        tight: true
      };
    }
  });
  const r2 = generateResponse({ intent: 'transfer_feasibility' }, mockCommuteMultiLeg, weekdayNow, depsTight);
  check('Agrees with dashboard: tight=true -> tight wording', r2.text.toLowerCase().includes('tight'));
  check('Card feasibility reflects tight', r2.card && r2.card.feasibility === 'Yes, but tight');
}

console.log('\nZero-Minute Transfer Is Not Treated As Missing Data:');
{
  const depsZero = Object.assign({}, mockDeps, {
    calculateJourneyMetrics: function() {
      return {
        firstArr: new Date('2026-01-01T08:00:00'),
        secondDep: new Date('2026-01-01T08:00:00'),
        transferMin: 0,
        transferStation: 'Hoboken',
        comfortable: false,
        tight: false
      };
    }
  });
  const r = generateResponse({ intent: 'transfer_feasibility' }, mockCommuteMultiLeg, weekdayNow, depsZero);
  check('A 0-minute transfer still returns a real answer, not missing data', r.card !== null && r.card.transferMin === 0);
  check('A 0-minute transfer is below the feasibility minimum', r.card?.feasibility === 'Not feasible');
  check('Does not claim data is incomplete', !r.text.toLowerCase().includes("don't have complete"));
}

console.log('\nSpecific Missing-Data Explanations:');
{
  const depsNoSecondLeg = Object.assign({}, mockDeps, {
    legStatus: function(leg) { return leg.serviceId === 'scheduled_path' ? 'UNAVAILABLE' : 'DEMO'; },
    calculateJourneyMetrics: function() {
      return { firstArr: new Date('2026-01-01T08:00:00'), secondDep: null, transferMin: null, transferStation: null };
    }
  });
  const r = generateResponse({ intent: 'transfer_feasibility' }, mockCommuteMultiLeg, weekdayNow, depsNoSecondLeg);
  check('Names the specific leg/operator that is missing', r.text.includes('UNAVAILABLE') || r.text.toLowerCase().includes('second leg') || r.text.toLowerCase().includes('path'));
  check('Does not fabricate a transfer time', !r.card);
}

console.log('\nNo Fabricated Trains When Schedule Is Empty:');
{
  const depsEmpty = Object.assign({}, mockDeps, {
    ScheduleService: Object.assign({}, mockScheduleService, { upcomingDepartures: function() { return []; } }),
    commutePlan: function() { return { feasible: true, board: new Date('2026-01-01T08:00:00') }; }
  });
  const r = generateResponse({ intent: 'missed_train' }, mockCommuteSingleLeg, weekdayNow, depsEmpty);
  check('No card fabricated when schedule is empty', !r.card);
  check('Explains the absence honestly', r.text.toLowerCase().includes("can't find"));
}

console.log('\nCorrection Phrasing Regression (exact reported user message):');
{
  // Uses the ACTUAL persisted commute schema (recurringDays as day-number
  // array, legs as {serviceId, preferredTime} only -- no 'station' field)
  // and the EXACT user message from the confirmed browser bug report.
  const eveningHomeCommute = {
    id: 'cmt_evening_home',
    name: 'Evening Home',
    recurringDays: [1, 2, 3, 4, 5],
    legs: [
      { serviceId: 'scheduled_path', preferredTime: 'next' },
      { serviceId: 'demo_hblr_reverse', preferredTime: 'next' }
    ]
  };
  const hblrDeps = Object.assign({}, mockDeps, {
    ScheduleService: Object.assign({}, mockScheduleService, {
      describeService: function(sid) {
        if (sid === 'demo_hblr_reverse') return { operatorName: 'Hudson-Bergen Light Rail', originName: 'Hoboken', destinationName: 'Port Imperial' };
        return mockScheduleService.describeService(sid);
      },
      upcomingDepartures: function(sid, bt) {
        if (sid === 'demo_hblr_reverse') {
          return [{ when: new Date('2026-12-07T17:30:00'), arr: new Date('2026-12-07T17:42:00'), headsign: 'Port Imperial' }];
        }
        return mockScheduleService.upcomingDepartures(sid, bt);
      }
    })
  });
  
  const parsed = parseIntent('Actually, I missed my Hudson-Bergen Light Rail');
  check('Intent is recognized as missed_train (was "unknown")', parsed.intent === 'missed_train');
  
  const r = generateResponse(parsed, eveningHomeCommute, new Date('2026-12-07T17:15:00'), hblrDeps);
  check('Does NOT fall back to the generic unknown-intent response', !r.text.includes("I'm not sure how to help with that"));
  check('Resolves to the Hudson-Bergen Light Rail leg', r.card && r.card.operator === 'Hudson-Bergen Light Rail');
  check('Returns a missed-train card, not a non-answer', r.card && r.card.type === 'missed-train');
}

console.log('\nAdditional Correction Phrasings (aliases and non-"missed" wording):');
{
  check('"Hudson Bergen Light Rail" (no hyphen) recognized', parseIntent('I missed my Hudson Bergen Light Rail').intent === 'missed_train');
  check('"No, I meant the light rail" recognized (no "missed"/"miss" at all)', parseIntent('No, I meant the light rail').intent === 'missed_train');
  check('"I missed my HBLR instead" recognized', parseIntent('I missed my HBLR instead').intent === 'missed_train');
  check('Plain "I missed my PATH" still works (no regression)', parseIntent('Actually, I missed my PATH').intent === 'missed_train');
  check('Unrelated "help" still classified correctly (no regression)', parseIntent('help').intent === 'help');
}

console.log('\nTuesday MVP Part 1 Validation 1: Never reuse a too-early connection:');
{
  // Engineered scenario: the missed leg's replacement arrives at the
  // transfer station at the SAME minute a connecting departure exists on
  // the timetable -- a real zero-minute "transfer" that cannot actually be
  // made. Found via real PATH/HBLR schedule testing (a PATH arriving
  // Hoboken 5:27 PM paired with an HBLR ALSO departing Hoboken 5:27 PM).
  const zeroBufferCommute = {
    id: 'cmt_zero_buffer', name: 'Zero Buffer Test', recurringDays: [1,2,3,4,5],
    legs: [
      { serviceId: 'test_leg0', preferredTime: 'next' },
      { serviceId: 'test_leg1', preferredTime: 'next' }
    ]
  };
  const zeroBufferDeps = {
    calculateJourneyMetrics: function() {
      return { finalArr: new Date('2026-01-01T17:39:00') }; // "originally planned" arrival
    },
    legStatus: function() { return 'SCHEDULED'; },
    commutePlan: function() { return { feasible: true, board: new Date('2026-01-01T17:04:00') }; },
    getSavedCommutes: function() { return [zeroBufferCommute]; },
    suggestCommuteId: function() { return 'cmt_zero_buffer'; },
    activeCommuteId: 'cmt_zero_buffer', activeLegIndex: 0, legBoarded: [],
    ScheduleService: {
      describeService: function(sid) {
        return sid === 'test_leg0' ? { operatorName: 'PATH', originName: 'Origin' } : { operatorName: 'HBLR', originName: 'Hoboken' };
      },
      upcomingDepartures: function(sid) {
        if (sid === 'test_leg0') {
          // Missed the planned train; the next one arrives Hoboken at 17:27.
          return [{ when: new Date('2026-01-01T17:12:00'), arr: new Date('2026-01-01T17:27:00') }];
        }
        return [];
      },
      // A real onwardDepartures: the ONLY timetabled HBLR at/after
      // (17:27 + 4min buffer = 17:31) is 17:44. A departure AT 17:27 itself
      // (zero buffer) must NEVER be returned here.
      onwardDepartures: function(sid, prevArrival, opts) {
        const minBufferMin = (opts && opts.minBufferMin != null) ? opts.minBufferMin : 4;
        const anchor = new Date(prevArrival.getTime() + minBufferMin * 60000);
        const allHblr = [
          { when: new Date('2026-01-01T17:27:00'), arr: new Date('2026-01-01T17:39:00') }, // zero-buffer, must be excluded
          { when: new Date('2026-01-01T17:44:00'), arr: new Date('2026-01-01T17:56:00') }  // the real, feasible one
        ];
        return allHblr.filter(function(d) { return d.when.getTime() >= anchor.getTime(); });
      }
    }
  };
  
  const resp = generateResponse({ intent: 'missed_train' }, zeroBufferCommute, new Date('2026-01-01T17:00:00'), zeroBufferDeps);
  check('Does NOT reuse the zero-buffer 5:27 PM connection', resp.card && resp.card.updatedArrival !== '5:39 PM');
  check('Correctly finds the real feasible 5:44 PM connection, arriving 5:56 PM', resp.card && resp.card.updatedArrival === '5:56 PM');
  check('Arrival delay (17 min) correctly differs from departure delay (8 min)', resp.card && resp.card.departureDelay === 8 && resp.card.arrivalDelay === 17);
}

// ===========================================================================
// SUMMARY
// ===========================================================================

console.log(`\\n${'='.repeat(60)}`);
console.log(`Total: ${pass + fail} tests | ${pass} passed | ${fail} failed`);

if (fail > 0) {
  console.log('\\n❌ SOME TESTS FAILED');
  process.exit(1);
} else {
  console.log('\\n✅ ALL TESTS PASSED');
  process.exit(0);
}
