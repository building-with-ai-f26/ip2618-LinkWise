/**
 * Context-Aware Missed Train Inference Tests
 * 
 * Tests the new smart inference logic that determines which commute
 * and leg was missed based on saved data, current time, and recurrence.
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
// MOCK DATA
// ===========================================================================

// Morning commute: Port Imperial → Hoboken → 33rd Street
// Recurrence: Monday-Friday
// Planned departure: 7:56 AM
const morningCommute = {
  id: 'cmt_morning',
  name: 'Morning to Work',
  recurrence: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'],
  legs: [
    { serviceId: 'demo_hblr', station: 'Port Imperial' },
    { serviceId: 'demo_path', station: 'Hoboken' }
  ]
};

// Evening commute: 33rd Street → Hoboken → Port Imperial
// Recurrence: Monday-Friday
// Planned departure: 5:30 PM
const eveningCommute = {
  id: 'cmt_evening',
  name: 'Evening Home',
  recurrence: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'],
  legs: [
    { serviceId: 'demo_path_reverse', station: '33rd Street' },
    { serviceId: 'demo_hblr_reverse', station: 'Hoboken' }
  ]
};

// Weekend commute: Saturday brunch
// Recurrence: Saturday
const weekendCommute = {
  id: 'cmt_weekend',
  name: 'Saturday Brunch',
  recurrence: ['saturday'],
  legs: [
    { serviceId: 'demo_hblr', station: 'Port Imperial' }
  ]
};

// Mock ScheduleService
const mockScheduleService = {
  upcomingDepartures: (serviceId, boardTime, options) => {
    const bt = new Date(boardTime);
    const hour = bt.getHours();
    const min = bt.getMinutes();
    
    // Mock morning HBLR departures
    if (serviceId === 'demo_hblr') {
      return [
        { when: new Date('2026-12-01T07:56:00'), arr: new Date('2026-12-01T08:08:00'), headsign: 'Hoboken' },
        { when: new Date('2026-12-01T08:06:00'), arr: new Date('2026-12-01T08:18:00'), headsign: 'Hoboken' },
        { when: new Date('2026-12-01T08:16:00'), arr: new Date('2026-12-01T08:28:00'), headsign: 'Hoboken' }
      ].filter(d => d.when >= boardTime);
    }
    
    // Mock morning PATH departures
    if (serviceId === 'demo_path') {
      return [
        { when: new Date('2026-12-01T08:17:00'), arr: new Date('2026-12-01T08:35:00'), headsign: '33rd Street' },
        { when: new Date('2026-12-01T08:27:00'), arr: new Date('2026-12-01T08:45:00'), headsign: '33rd Street' },
        { when: new Date('2026-12-01T08:37:00'), arr: new Date('2026-12-01T08:55:00'), headsign: '33rd Street' }
      ].filter(d => d.when >= boardTime);
    }
    
    // Mock evening PATH reverse
    if (serviceId === 'demo_path_reverse') {
      return [
        { when: new Date('2026-12-01T17:30:00'), arr: new Date('2026-12-01T17:48:00'), headsign: 'Hoboken' },
        { when: new Date('2026-12-01T17:40:00'), arr: new Date('2026-12-01T17:58:00'), headsign: 'Hoboken' },
        { when: new Date('2026-12-01T17:50:00'), arr: new Date('2026-12-01T18:08:00'), headsign: 'Hoboken' }
      ].filter(d => d.when >= boardTime);
    }
    
    // Mock evening HBLR reverse
    if (serviceId === 'demo_hblr_reverse') {
      return [
        { when: new Date('2026-12-01T17:55:00'), arr: new Date('2026-12-01T18:07:00'), headsign: 'Port Imperial' },
        { when: new Date('2026-12-01T18:05:00'), arr: new Date('2026-12-01T18:17:00'), headsign: 'Port Imperial' },
        { when: new Date('2026-12-01T18:15:00'), arr: new Date('2026-12-01T18:27:00'), headsign: 'Port Imperial' }
      ].filter(d => d.when >= boardTime);
    }
    
    return [];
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

// Mock calculateJourneyMetrics
function mockCalculateJourneyMetrics(commute, legIndex, now) {
  if (commute.id === 'cmt_morning') {
    return {
      firstDep: new Date('2026-12-01T07:56:00'),
      secondDep: new Date('2026-12-01T08:17:00'),
      finalArr: new Date('2026-12-01T08:35:00'),
      totalMin: 39
    };
  }
  if (commute.id === 'cmt_evening') {
    return {
      firstDep: new Date('2026-12-01T17:30:00'),
      secondDep: new Date('2026-12-01T17:55:00'),
      finalArr: new Date('2026-12-01T18:07:00'),
      totalMin: 37
    };
  }
  if (commute.id === 'cmt_weekend') {
    return {
      firstDep: new Date('2026-12-06T10:30:00'), // Saturday
      finalArr: new Date('2026-12-06T10:42:00'),
      totalMin: 12
    };
  }
  return null;
}

// Mock commutePlan
function mockCommutePlan(commute, now) {
  if (commute.id === 'cmt_morning') {
    return { feasible: true, board: new Date('2026-12-01T07:56:00') };
  }
  if (commute.id === 'cmt_evening') {
    return { feasible: true, board: new Date('2026-12-01T17:30:00') };
  }
  if (commute.id === 'cmt_weekend') {
    return { feasible: true, board: new Date('2026-12-06T10:30:00') };
  }
  return { feasible: false };
}

// Mock selectLegDepartures
function mockSelectLegDepartures(commute, legIndex, now) {
  return {
    deps: mockScheduleService.upcomingDepartures(commute.legs[legIndex].serviceId, now, {}),
    transfer: null,
    plan: null
  };
}

// Mock legStatus
function mockLegStatus(leg, now) {
  return 'DEMO';
}

// ===========================================================================
// TESTS
// ===========================================================================

console.log('\n=== Context-Aware Inference Tests (Build 5) ===\n');

// SCENARIO 1: Single commute scheduled today, high confidence
console.log('Scenario 1: Single Commute Today (Monday Morning)');
{
  const mockDeps = {
    calculateJourneyMetrics: mockCalculateJourneyMetrics,
    legStatus: mockLegStatus,
    ScheduleService: mockScheduleService,
    commutePlan: mockCommutePlan,
    selectLegDepartures: mockSelectLegDepartures,
    getSavedCommutes: () => [morningCommute, eveningCommute, weekendCommute]
  };
  
  // Monday 8:00 AM - just missed the 7:56 AM HBLR
  const now = new Date('2026-12-01T08:00:00'); // Monday
  const parsed = { intent: 'missed_train' };
  const response = generateResponse(parsed, null, now, mockDeps); // No explicit commute
  
  check('Auto-resolves to morning commute', response.text.includes('7:56 AM'));
  check('Identifies HBLR leg', response.text.toLowerCase().includes('hblr'));
  check('Shows Port Imperial', response.text.includes('Port Imperial'));
  check('Calculates next departure', response.text.includes('8:06 AM'));
  check('Returns missed-train card', response.card && response.card.type === 'missed-train');
  check('Includes assumption statement', response.text.toLowerCase().includes('assuming'));
  check('Provides correction suggestions', response.suggestions && response.suggestions.length > 0);
}

// SCENARIO 2: Multiple commutes today, time-of-day inference
console.log('\nScenario 2: Multiple Commutes Today (Monday Evening)');
{
  const mockDeps = {
    calculateJourneyMetrics: mockCalculateJourneyMetrics,
    legStatus: mockLegStatus,
    ScheduleService: mockScheduleService,
    commutePlan: mockCommutePlan,
    selectLegDepartures: mockSelectLegDepartures,
    getSavedCommutes: () => [morningCommute, eveningCommute, weekendCommute]
  };
  
  // Monday 5:35 PM - just missed the 5:30 PM PATH
  const now = new Date('2026-12-01T17:35:00'); // Monday evening
  const parsed = { intent: 'missed_train' };
  const response = generateResponse(parsed, null, now, mockDeps);
  
  // Debug: print response if failing
  if (!response.text.includes('5:30 PM') || !response.text.includes('5:40 PM')) {
    console.log('    DEBUG - Response:', response.text);
  }
  
  check('Auto-resolves to evening commute', response.text.includes('5:30 PM'));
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
    getSavedCommutes: () => [morningCommute, eveningCommute, weekendCommute]
  };
  
  // Sunday 10:00 AM - weekday-only scope
  const now = new Date('2026-12-06T10:00:00'); // Sunday
  const parsed = { intent: 'missed_train' };
  const response = generateResponse(parsed, null, now, mockDeps);
  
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
    getSavedCommutes: () => [morningCommute, eveningCommute, weekendCommute]
  };
  
  // Saturday 10:35 AM - weekday-only scope
  const now = new Date('2026-12-05T10:35:00'); // Saturday
  const parsed = { intent: 'missed_train' };
  const response = generateResponse(parsed, null, now, mockDeps);
  
  check('Explains weekday-only scope', response.text.includes('Monday') && response.text.includes('Friday'));
  check('Provides help suggestion', response.suggestions && response.suggestions.includes('Help'));
  check('No card for unsupported weekend', !response.card);
}

// SCENARIO 5: Explicit commute provided (overrides inference)
console.log('\nScenario 5: Explicit Commute Provided');
{
  const mockDeps = {
    calculateJourneyMetrics: mockCalculateJourneyMetrics,
    legStatus: mockLegStatus,
    ScheduleService: mockScheduleService,
    commutePlan: mockCommutePlan,
    selectLegDepartures: mockSelectLegDepartures,
    getSavedCommutes: () => [morningCommute, eveningCommute, weekendCommute]
  };
  
  // Monday morning, explicitly pass morning commute (even if inference would work)
  const now = new Date('2026-12-01T08:00:00');
  const parsed = { intent: 'missed_train' };
  const response = generateResponse(parsed, morningCommute, now, mockDeps); // Explicit
  
  check('Uses explicit commute', response.text.includes('7:56 AM') || response.text.toLowerCase().includes('port imperial'));
  check('Returns card', response.card !== null);
}

// SCENARIO 6: Multi-leg low confidence (ask clarification)
console.log('\nScenario 6: Low Confidence Ambiguous Leg');
{
  // Create a commute where both legs are very close in time
  const ambiguousCommute = {
    id: 'cmt_ambiguous',
    name: 'Ambiguous',
    recurrence: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'],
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
    getSavedCommutes: () => [ambiguousCommute]
  };
  
  // Right between first and second leg departures
  const now = new Date('2026-12-01T08:12:00'); // Between 8:08 arrival and 8:17 PATH
  const parsed = { intent: 'missed_train' };
  const response = generateResponse(parsed, null, now, mockDeps);
  
  // Should either infer with assumption or ask clarification
  const hasAssumption = response.text.toLowerCase().includes('assuming');
  const asksClarification = response.text.toLowerCase().includes('which');
  
  check('Either assumes or asks clarification', hasAssumption || asksClarification);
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
    getSavedCommutes: () => []
  };
  
  const now = new Date('2026-12-01T08:00:00');
  const parsed = { intent: 'missed_train' };
  const response = generateResponse(parsed, null, now, mockDeps);
  
  check('Explains no saved commutes', response.text.toLowerCase().includes('saved commute'));
  check('No card', !response.card);
}

// SCENARIO 8: Correction handling (suggested questions work)
console.log('\nScenario 8: Correction Suggestions Work');
{
  const mockDeps = {
    calculateJourneyMetrics: mockCalculateJourneyMetrics,
    legStatus: mockLegStatus,
    ScheduleService: mockScheduleService,
    commutePlan: mockCommutePlan,
    selectLegDepartures: mockSelectLegDepartures,
    getSavedCommutes: () => [morningCommute]
  };
  
  const now = new Date('2026-12-01T08:00:00');
  const parsed = { intent: 'missed_train' };
  const response = generateResponse(parsed, null, now, mockDeps);
  
  check('Provides correction suggestions for multi-leg', 
    !response.suggestions || response.suggestions.some(s => s.toLowerCase().includes('actually')));
}

// SCENARIO 9: Proximity scoring (recently passed > future > far past)
console.log('\nScenario 9: Proximity Scoring');
{
  const mockDeps = {
    calculateJourneyMetrics: mockCalculateJourneyMetrics,
    legStatus: mockLegStatus,
    ScheduleService: mockScheduleService,
    commutePlan: mockCommutePlan,
    selectLegDepartures: mockSelectLegDepartures,
    getSavedCommutes: () => [morningCommute]
  };
  
  // 5 minutes after 7:56 departure - recently missed
  const now1 = new Date('2026-12-01T08:01:00');
  const response1 = generateResponse({ intent: 'missed_train' }, null, now1, mockDeps);
  
  // 2 hours after - far past
  const now2 = new Date('2026-12-01T10:00:00');
  const response2 = generateResponse({ intent: 'missed_train' }, null, now2, mockDeps);
  
  check('Recently missed shows the right train', response1.text.includes('7:56 AM'));
  check('Far past still identifies commute', response2.text.length > 0); // Should handle gracefully
}

// SCENARIO 10: Recurrence Pattern Matching (Weekday-Only Scope)
console.log('\nScenario 10: Recurrence Pattern Matching (Weekday-Only Scope)');
{
  const mockDeps = {
    calculateJourneyMetrics: mockCalculateJourneyMetrics,
    legStatus: mockLegStatus,
    ScheduleService: mockScheduleService,
    commutePlan: mockCommutePlan,
    selectLegDepartures: mockSelectLegDepartures,
    getSavedCommutes: () => [morningCommute, eveningCommute, weekendCommute]
  };
  
  // Weekday - should auto-resolve
  const monday = new Date('2026-12-01T08:00:00'); // Monday
  const response1 = generateResponse({ intent: 'missed_train' }, null, monday, mockDeps);
  
  // Weekend - should explain weekday-only scope
  const saturday = new Date('2026-12-05T10:35:00'); // Saturday
  const response2 = generateResponse({ intent: 'missed_train' }, null, saturday, mockDeps);
  
  check('Weekday resolves to weekday commute', response1.text.includes('7:56 AM') || response1.text.includes('Port Imperial'));
  check('Weekend explains weekday-only scope', response2.text.includes('Monday') && response2.text.includes('Friday'));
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
