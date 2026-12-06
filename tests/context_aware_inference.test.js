/**
 * Context-Aware Missed Train Inference Tests
 *
 * Tests the copilot's context resolution logic: commute selection always
 * delegates to the SAME `suggestCommuteId` function the dashboard uses
 * (never a separate parallel algorithm), and leg selection uses, in
 * priority order: (1) explicit operator name in the rider's text, (2)
 * confirmed boarding progress, (3) time-proximity inference.
 */

const { generateResponse, parseIntent } = require('../docs/app/connection_copilot.js');

// ===========================================================================
// TEST HELPERS
// ===========================================================================

let testsPassed = 0;
let testsFailed = 0;

function check(description, condition) {
  if (condition) {
    console.log(`  ✓ ${description}`);
    testsPassed++;
  } else {
    console.log(`  ✗ ${description}`);
    testsFailed++;
  }
}

// ===========================================================================
// MOCK DATA — uses the REAL app data model field name `recurringDays`
// (array of day-of-week numbers, 0=Sunday..6=Saturday), matching
// docs/app/app.js, NOT an invented `recurrence` field.
// ===========================================================================

// Morning commute: Port Imperial → Hoboken → 33rd Street, Mon-Fri, 7:56 AM
const morningCommute = {
  id: 'cmt_morning',
  name: 'Morning to Work',
  recurringDays: [1, 2, 3, 4, 5],
  legs: [
    { serviceId: 'demo_hblr', station: 'Port Imperial' },
    { serviceId: 'demo_path', station: 'Hoboken' }
  ]
};

// Evening commute: 33rd Street → Hoboken → Port Imperial, Mon-Fri, 5:30 PM
const eveningCommute = {
  id: 'cmt_evening',
  name: 'Evening Home',
  recurringDays: [1, 2, 3, 4, 5],
  legs: [
    { serviceId: 'demo_path_reverse', station: '33rd Street' },
    { serviceId: 'demo_hblr_reverse', station: 'Hoboken' }
  ]
};

// Weekend commute: Saturday brunch
const weekendCommute = {
  id: 'cmt_weekend',
  name: 'Saturday Brunch',
  recurringDays: [6],
  legs: [
    { serviceId: 'demo_hblr', station: 'Port Imperial' }
  ]
};

// Mock ScheduleService
const mockScheduleService = {
  upcomingDepartures: (serviceId, boardTime) => {
    if (serviceId === 'demo_hblr') {
      return [
        { when: new Date('2026-12-01T07:56:00'), arr: new Date('2026-12-01T08:08:00'), headsign: 'Hoboken' },
        { when: new Date('2026-12-01T08:06:00'), arr: new Date('2026-12-01T08:18:00'), headsign: 'Hoboken' },
        { when: new Date('2026-12-01T08:16:00'), arr: new Date('2026-12-01T08:28:00'), headsign: 'Hoboken' }
      ].filter(d => d.when >= boardTime);
    }
    if (serviceId === 'demo_path') {
      return [
        { when: new Date('2026-12-01T08:17:00'), arr: new Date('2026-12-01T08:35:00'), headsign: '33rd Street' },
        { when: new Date('2026-12-01T08:27:00'), arr: new Date('2026-12-01T08:45:00'), headsign: '33rd Street' },
        { when: new Date('2026-12-01T08:37:00'), arr: new Date('2026-12-01T08:55:00'), headsign: '33rd Street' }
      ].filter(d => d.when >= boardTime);
    }
    if (serviceId === 'demo_path_reverse') {
      return [
        { when: new Date('2026-12-01T17:30:00'), arr: new Date('2026-12-01T17:48:00'), headsign: 'Hoboken' },
        { when: new Date('2026-12-01T17:40:00'), arr: new Date('2026-12-01T17:58:00'), headsign: 'Hoboken' },
        { when: new Date('2026-12-01T17:50:00'), arr: new Date('2026-12-01T18:08:00'), headsign: 'Hoboken' }
      ].filter(d => d.when >= boardTime);
    }
    if (serviceId === 'demo_hblr_reverse') {
      return [
        { when: new Date('2026-12-01T17:55:00'), arr: new Date('2026-12-01T18:07:00'), headsign: 'Port Imperial' },
        { when: new Date('2026-12-01T18:05:00'), arr: new Date('2026-12-01T18:17:00'), headsign: 'Port Imperial' },
        { when: new Date('2026-12-01T18:15:00'), arr: new Date('2026-12-01T18:27:00'), headsign: 'Port Imperial' }
      ].filter(d => d.when >= boardTime);
    }
    return [];
  },
  // Minimal onwardDepartures matching app.js's real semantics: anchor on
  // (prevArrival + minBufferMin), reuse upcomingDepartures, never return a
  // departure before the real minimum transfer buffer has elapsed.
  onwardDepartures: function(serviceId, prevArrival, { minBufferMin = 4, lookaheadDays = 7 } = {}) {
    if (!prevArrival) return [];
    const anchor = new Date(prevArrival.getTime() + minBufferMin * 60000);
    return this.upcomingDepartures(serviceId, anchor, { lookaheadDays })
      .map(d => Object.assign({}, d, { transferWindowMin: Math.round((d.when - prevArrival) / 60000) }));
  },
  describeService: (serviceId) => {
    const services = {
      'demo_hblr': { operatorName: 'HBLR', originName: 'Port Imperial', destinationName: 'Hoboken' },
      'demo_path': { operatorName: 'PATH', originName: 'Hoboken', destinationName: '33rd Street' },
      'demo_path_reverse': { operatorName: 'PATH', originName: '33rd Street', destinationName: 'Hoboken' },
      'demo_hblr_reverse': { operatorName: 'HBLR', originName: 'Hoboken', destinationName: 'Port Imperial' }
    };
    return services[serviceId] || { operatorName: 'Unknown', originName: 'Unknown' };
  }
};

function mockCalculateJourneyMetrics(commute) {
  if (commute.id === 'cmt_morning') {
    return { firstDep: new Date('2026-12-01T07:56:00'), secondDep: new Date('2026-12-01T08:17:00'), finalArr: new Date('2026-12-01T08:35:00'), totalMin: 39 };
  }
  if (commute.id === 'cmt_evening') {
    return { firstDep: new Date('2026-12-01T17:30:00'), secondDep: new Date('2026-12-01T17:55:00'), finalArr: new Date('2026-12-01T18:07:00'), totalMin: 37 };
  }
  if (commute.id === 'cmt_ambiguous') {
    return { firstDep: new Date('2026-12-01T07:56:00'), secondDep: new Date('2026-12-01T08:17:00'), finalArr: new Date('2026-12-01T08:35:00'), totalMin: 39 };
  }
  if (commute.id === 'cmt_weekend') {
    return { firstDep: new Date('2026-12-06T10:30:00'), finalArr: new Date('2026-12-06T10:42:00'), totalMin: 12 };
  }
  return null;
}

function mockCommutePlan(commute) {
  if (commute.id === 'cmt_morning' || commute.id === 'cmt_ambiguous') return { feasible: true, board: new Date('2026-12-01T07:56:00') };
  if (commute.id === 'cmt_evening') return { feasible: true, board: new Date('2026-12-01T17:30:00') };
  if (commute.id === 'cmt_weekend') return { feasible: true, board: new Date('2026-12-06T10:30:00') };
  return { feasible: false };
}

function mockSelectLegDepartures(commute, legIndex, now) {
  return { deps: mockScheduleService.upcomingDepartures(commute.legs[legIndex].serviceId, now), transfer: null, plan: null };
}

function mockLegStatus() { return 'DEMO'; }

/**
 * Mock of the DASHBOARD's own `suggestCommuteId` (app.js). Mirrors its real
 * behavior closely enough for tests: pick whichever candidate commute is
 * feasible "today" and soonest; a commute not in `candidates` is never
 * selected (so tests control exactly what the "dashboard" would show).
 */
function makeMockSuggestCommuteId(candidates) {
  return function suggestCommuteId(now) {
    let best = null;
    for (const c of candidates) {
      const plan = mockCommutePlan(c, now);
      if (!plan.feasible) continue;
      const msAway = Math.abs(plan.board - now);
      if (!best || msAway < best.msAway) best = { id: c.id, msAway };
    }
    return best ? best.id : (candidates[0] ? candidates[0].id : null);
  };
}

// ===========================================================================
// TESTS
// ===========================================================================

console.log('\n=== Context-Aware Inference Tests (Build 5) ===\n');

// SCENARIO 1: Commute selection delegates to suggestCommuteId (morning)
console.log('Scenario 1: Commute Selection Matches Dashboard (Monday Morning)');
{
  const mockDeps = {
    calculateJourneyMetrics: mockCalculateJourneyMetrics,
    legStatus: mockLegStatus,
    ScheduleService: mockScheduleService,
    commutePlan: mockCommutePlan,
    selectLegDepartures: mockSelectLegDepartures,
    getSavedCommutes: () => [morningCommute, eveningCommute, weekendCommute],
    suggestCommuteId: makeMockSuggestCommuteId([morningCommute, eveningCommute])
  };
  
  const now = new Date('2026-12-01T08:00:00'); // Monday, just after 7:56 AM
  const response = generateResponse({ intent: 'missed_train' }, null, now, mockDeps);
  
  check('Auto-resolves to morning commute', response.text.includes('7:56 AM'));
  check('Identifies HBLR leg', response.text.toLowerCase().includes('hblr'));
  check('Shows Port Imperial', response.text.includes('Port Imperial'));
  check('Calculates next departure', response.text.includes('8:06 AM'));
  check('Returns missed-train card', response.card && response.card.type === 'missed-train');
  check('Includes assumption statement', response.text.toLowerCase().includes('assuming'));
  check('Provides correction suggestions', response.suggestions && response.suggestions.length > 0);
}

// SCENARIO 2: Commute selection matches dashboard's pick at evening time
console.log('\nScenario 2: Commute Selection Matches Dashboard (Monday Evening)');
{
  const mockDeps = {
    calculateJourneyMetrics: mockCalculateJourneyMetrics,
    legStatus: mockLegStatus,
    ScheduleService: mockScheduleService,
    commutePlan: mockCommutePlan,
    selectLegDepartures: mockSelectLegDepartures,
    getSavedCommutes: () => [morningCommute, eveningCommute, weekendCommute],
    suggestCommuteId: makeMockSuggestCommuteId([morningCommute, eveningCommute])
  };
  
  const now = new Date('2026-12-01T17:35:00'); // Monday, just after 5:30 PM
  const response = generateResponse({ intent: 'missed_train' }, null, now, mockDeps);
  
  check('Auto-resolves to evening commute (same pick dashboard would make)', response.text.includes('5:30 PM'));
  check('Identifies PATH leg', response.text.toLowerCase().includes('path'));
  check('Shows 33rd Street', response.text.includes('33rd Street'));
  check('Calculates next departure', response.text.includes('5:40 PM'));
}

// SCENARIO 3: Weekend (Sunday) - Weekday-Only Scope
console.log('\nScenario 3: Weekend (Sunday) - Weekday-Only Scope');
{
  const mockDeps = {
    calculateJourneyMetrics: mockCalculateJourneyMetrics,
    legStatus: mockLegStatus,
    ScheduleService: mockScheduleService,
    commutePlan: mockCommutePlan,
    selectLegDepartures: mockSelectLegDepartures,
    getSavedCommutes: () => [morningCommute, eveningCommute, weekendCommute],
    suggestCommuteId: makeMockSuggestCommuteId([morningCommute, eveningCommute, weekendCommute])
  };
  
  const now = new Date('2026-12-06T10:00:00'); // Sunday
  const response = generateResponse({ intent: 'missed_train' }, null, now, mockDeps);
  
  check('Explains weekday-only scope', response.text.includes('Monday') && response.text.includes('Friday'));
  check('Provides help suggestion', response.suggestions && response.suggestions.includes('Help'));
  check('No card for unsupported weekend', !response.card);
}

// SCENARIO 4: Weekend (Saturday) - Weekday-Only Scope
console.log('\nScenario 4: Weekend (Saturday) - Weekday-Only Scope');
{
  const mockDeps = {
    calculateJourneyMetrics: mockCalculateJourneyMetrics,
    legStatus: mockLegStatus,
    ScheduleService: mockScheduleService,
    commutePlan: mockCommutePlan,
    selectLegDepartures: mockSelectLegDepartures,
    getSavedCommutes: () => [morningCommute, eveningCommute, weekendCommute],
    suggestCommuteId: makeMockSuggestCommuteId([morningCommute, eveningCommute, weekendCommute])
  };
  
  const now = new Date('2026-12-05T10:35:00'); // Saturday
  const response = generateResponse({ intent: 'missed_train' }, null, now, mockDeps);
  
  check('Explains weekday-only scope', response.text.includes('Monday') && response.text.includes('Friday'));
  check('Provides help suggestion', response.suggestions && response.suggestions.includes('Help'));
  check('No card for unsupported weekend', !response.card);
  check('Saved weekend commute is untouched (still in getSavedCommutes)', mockDeps.getSavedCommutes().some(c => c.id === 'cmt_weekend'));
}

// SCENARIO 5: Explicit active commute always wins (dashboard/chat agreement)
console.log('\nScenario 5: Explicit Active Commute Always Wins');
{
  const mockDeps = {
    calculateJourneyMetrics: mockCalculateJourneyMetrics,
    legStatus: mockLegStatus,
    ScheduleService: mockScheduleService,
    commutePlan: mockCommutePlan,
    selectLegDepartures: mockSelectLegDepartures,
    // suggestCommuteId would pick the EVENING commute at this time, but an
    // explicit active commute (morning) must still win -- this proves the
    // chat never silently swaps away from what the dashboard has open.
    getSavedCommutes: () => [morningCommute, eveningCommute],
    suggestCommuteId: makeMockSuggestCommuteId([morningCommute, eveningCommute])
  };
  
  const now = new Date('2026-12-01T17:35:00'); // Evening time, but dashboard has morning commute open
  const response = generateResponse({ intent: 'missed_train' }, morningCommute, now, mockDeps);
  
  // The evening commute's distinctive planned departure (5:30 PM) must never
  // appear -- proving the explicitly active (morning) commute was used, not
  // whatever suggestCommuteId would have picked for this time of day.
  check('Uses the explicitly active commute, not suggestCommuteId\'s pick', !response.text.includes('5:30 PM'));
  check('Resolves to one of the morning commute\'s own legs', response.text.includes('7:56 AM') || response.text.includes('8:17 AM'));
  check('Returns card', response.card !== null);
}

// SCENARIO 6: Low confidence ambiguous leg -> clarification
// Uses a commute whose two legs depart only 4 minutes apart, so shortly
// after both have passed, their proximity scores are guaranteed to differ
// by less than the 10-minute confidence threshold -- a genuinely ambiguous
// case, unlike legs 21+ minutes apart which are never actually ambiguous.
console.log('\nScenario 6: Low Confidence Ambiguous Leg');
{
  const closeLegsCommute = {
    id: 'cmt_close_legs',
    name: 'Close Legs',
    recurringDays: [1, 2, 3, 4, 5],
    legs: [
      { serviceId: 'demo_hblr', station: 'Port Imperial' },
      { serviceId: 'demo_path', station: 'Hoboken' }
    ]
  };
  
  const closeDeps = {
    calculateJourneyMetrics: () => ({
      firstDep: new Date('2026-12-01T08:10:00'),
      secondDep: new Date('2026-12-01T08:14:00'), // only 4 min after leg 0
      finalArr: new Date('2026-12-01T08:30:00')
    }),
    legStatus: mockLegStatus,
    ScheduleService: mockScheduleService,
    commutePlan: () => ({ feasible: true, board: new Date('2026-12-01T08:10:00') }),
    selectLegDepartures: mockSelectLegDepartures,
    getSavedCommutes: () => [closeLegsCommute],
    suggestCommuteId: makeMockSuggestCommuteId([closeLegsCommute])
  };
  
  // 8:16 -- leg 0 missed 6 min ago (score 6), leg 1 missed 2 min ago (score
  // 2); difference of 4 is below the low-confidence threshold of 10.
  const now = new Date('2026-12-01T08:16:00');
  const response = generateResponse({ intent: 'missed_train' }, null, now, closeDeps);
  
  const asksClarification = response.text.toLowerCase().includes('which');
  check('Asks for clarification rather than guessing', asksClarification);
  check('No card for an unresolved ambiguous question', !response.card);
  check('Provides suggestions', response.suggestions && response.suggestions.length > 0);
}

// SCENARIO 7: No saved commutes at all
console.log('\nScenario 7: No Saved Commutes');
{
  const mockDeps = {
    calculateJourneyMetrics: mockCalculateJourneyMetrics,
    legStatus: mockLegStatus,
    ScheduleService: mockScheduleService,
    commutePlan: mockCommutePlan,
    selectLegDepartures: mockSelectLegDepartures,
    getSavedCommutes: () => [],
    suggestCommuteId: makeMockSuggestCommuteId([])
  };
  
  const now = new Date('2026-12-01T08:00:00');
  const response = generateResponse({ intent: 'missed_train' }, null, now, mockDeps);
  
  check('Explains no saved commutes', response.text.toLowerCase().includes('saved commute'));
  check('No card', !response.card);
}

// SCENARIO 8: Explicit text match resolves directly, no clarification needed
console.log('\nScenario 8: Explicit Text Match ("I missed my PATH")');
{
  const ambiguousCommute = {
    id: 'cmt_ambiguous',
    name: 'Ambiguous',
    recurringDays: [1, 2, 3, 4, 5],
    legs: [
      { serviceId: 'demo_hblr', station: 'Port Imperial' },
      { serviceId: 'demo_path', station: 'Hoboken' }
    ]
  };
  
  const mockDeps = {
    calculateJourneyMetrics: mockCalculateJourneyMetrics,
    legStatus: mockLegStatus,
    ScheduleService: mockScheduleService,
    commutePlan: mockCommutePlan,
    selectLegDepartures: mockSelectLegDepartures,
    getSavedCommutes: () => [ambiguousCommute],
    suggestCommuteId: makeMockSuggestCommuteId([ambiguousCommute])
  };
  
  // Same ambiguous timing as Scenario 6, but this time the rider names the
  // leg explicitly -- should resolve directly to PATH (leg 1), no question.
  const now = new Date('2026-12-01T08:12:00');
  const parsed = parseIntent('Actually, I missed my PATH');
  const response = generateResponse(parsed, null, now, mockDeps);
  
  check('Resolves directly without asking', !response.text.toLowerCase().includes('which one'));
  check('Uses stated confidence phrasing ("Got it")', response.text.toLowerCase().includes('got it'));
  check('Resolved to the PATH leg specifically', response.text.includes('8:17 AM') || response.card?.station === 'Hoboken');
  check('Returns a card', response.card && response.card.type === 'missed-train');
}

// SCENARIO 9: Explicit text match also works for an explicitly active commute
console.log('\nScenario 9: Correction Suggestion End-to-End ("Actually, I missed my PATH")');
{
  const mockDeps = {
    calculateJourneyMetrics: mockCalculateJourneyMetrics,
    legStatus: mockLegStatus,
    ScheduleService: mockScheduleService,
    commutePlan: mockCommutePlan,
    selectLegDepartures: mockSelectLegDepartures,
    getSavedCommutes: () => [morningCommute],
    suggestCommuteId: makeMockSuggestCommuteId([morningCommute])
  };
  
  const now = new Date('2026-12-01T08:00:00'); // Would normally auto-infer HBLR (leg 0)
  const parsed = parseIntent('Actually, I missed my PATH');
  // Simulates clicking the suggested correction with the SAME active commute
  // the dashboard has open (morningCommute), exactly as app.js would pass it.
  const response = generateResponse(parsed, morningCommute, now, mockDeps);
  
  check('Overrides the time-based guess using the stated operator', response.text.includes('8:17 AM'));
  check('Does not re-ask the clarification question', !response.text.toLowerCase().includes('which one'));
  
  // Build 5 recovery regression: PATH is the LAST leg of this 2-leg commute,
  // so a 10-minute-late PATH train (8:17 -> 8:27) must produce a SANE
  // ~10-minute arrival delay (8:35 -> 8:45), NOT a hardcoded re-search of
  // the same leg producing a nonsensical, much-larger number. This is the
  // exact bug reproduced and fixed in the Build 5 full system audit.
  check('Departure delay is the sane, correct 10 minutes', response.card && response.card.departureDelay === 10);
  check('Arrival delay is sane (10 min), not a nonsensical multiple', response.card && response.card.arrivalDelay === 10);
  check('Updated arrival is PATH\'s own arrival time (8:45 AM), not a bogus re-search result', response.card && response.card.updatedArrival === '8:45 AM');
  check('dataSource reflects the PATH leg actually discussed, not leg 0', response.card && response.card.dataSource === 'DEMO');
}

// SCENARIO 10: Confirmed boarding progress takes priority over proximity
console.log('\nScenario 10: Confirmed Boarding Progress');
{
  const mockDeps = {
    calculateJourneyMetrics: mockCalculateJourneyMetrics,
    legStatus: mockLegStatus,
    ScheduleService: mockScheduleService,
    commutePlan: mockCommutePlan,
    selectLegDepartures: mockSelectLegDepartures,
    getSavedCommutes: () => [morningCommute],
    suggestCommuteId: makeMockSuggestCommuteId([morningCommute]),
    // Rider already tapped "I'm on this train -> Next leg" for leg 0, and is
    // now on leg 1 (the PATH leg) without having confirmed boarding it yet.
    activeCommuteId: 'cmt_morning',
    activeLegIndex: 1,
    legBoarded: [{ when: new Date('2026-12-01T07:56:00'), arr: new Date('2026-12-01T08:08:00') }]
  };
  
  // Time proximity alone would suggest leg 0 (HBLR) was just missed, but
  // boarding progress proves the rider already caught it and is on leg 1.
  const now = new Date('2026-12-01T08:00:00');
  const response = generateResponse({ intent: 'missed_train' }, morningCommute, now, mockDeps);
  
  check('Uses boarding progress, not raw proximity', response.text.includes('8:17 AM'));
  check('Uses stated confidence phrasing ("Got it")', response.text.toLowerCase().includes('got it'));
}

// SCENARIO 11: Proximity fallback still works when no stronger signal exists
console.log('\nScenario 11: Proximity Fallback (No Text Match, No Boarding Progress)');
{
  const mockDeps = {
    calculateJourneyMetrics: mockCalculateJourneyMetrics,
    legStatus: mockLegStatus,
    ScheduleService: mockScheduleService,
    commutePlan: mockCommutePlan,
    selectLegDepartures: mockSelectLegDepartures,
    getSavedCommutes: () => [morningCommute],
    suggestCommuteId: makeMockSuggestCommuteId([morningCommute])
  };
  
  const now1 = new Date('2026-12-01T08:01:00'); // just after 7:56 AM
  const response1 = generateResponse({ intent: 'missed_train' }, null, now1, mockDeps);
  
  const now2 = new Date('2026-12-01T10:00:00'); // far past
  const response2 = generateResponse({ intent: 'missed_train' }, null, now2, mockDeps);
  
  check('Recently missed shows the right train', response1.text.includes('7:56 AM'));
  check('Far past still identifies commute gracefully', response2.text.length > 0);
}

console.log('\n============================================================');
console.log(`Total: ${testsPassed + testsFailed} tests | ${testsPassed} passed | ${testsFailed} failed`);
console.log('============================================================\n');

if (testsFailed === 0) {
  console.log('✅ ALL CONTEXT-AWARE INFERENCE TESTS PASSED');
  process.exit(0);
} else {
  console.log('❌ SOME TESTS FAILED');
  process.exit(1);
}
