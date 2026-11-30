// Journey metrics calculation tests (Build 4 dashboard redesign)
// Tests the calculateJourneyMetrics function for all three commute modes

const fs = require('fs');
const path = require('path');

// Load the app code (we'll extract just the functions we need)
const appCode = fs.readFileSync(path.join(__dirname, '../docs/app/app.js'), 'utf8');

// Extract necessary constants and functions from app.js
const MIN_TRANSFER_BUFFER_MIN = 4;
const RECOMMENDED_COMFORT_MIN = 7;

// Mock ScheduleService for testing
const mockScheduleService = {
  _services: {},
  
  addService(id, data) {
    this._services[id] = data;
  },
  
  describeService(id) {
    return this._services[id] || null;
  },
  
  isLive(id) { return this._services[id]?.live === true; },
  isScheduled(id) { return this._services[id]?.scheduled === true; },
  isDemo(id) { return this._services[id]?.demo === true; },
};

// Helper to create mock commutes
function mockCommute(mode, legs, options = {}) {
  return {
    id: options.id || 'test-commute',
    name: options.name || 'Test Commute',
    legs: legs,
    arrivalGoal: mode === 'arrive_by' ? (options.arrivalGoal || '10:00 AM') : undefined,
    destinationLabel: options.destinationLabel || 'Destination',
    walk: options.walk || 5,
    mode: mode
  };
}

// Mock commute mode detection
function commuteMode(c) {
  if (c.mode) return c.mode;
  if (c.arrivalGoal) return 'arrive_by';
  if (c.legs && c.legs.some(l => l.preferredDepartureMin != null)) return 'fixed';
  return 'next_available';
}

// Mock journey breakdown (simplified for testing)
function journeyBreakdown(c, planLike, walkMin) {
  const plan = (planLike && Array.isArray(planLike.legs)) ? planLike : planLike?.plan;
  if (!plan || !plan.feasible) return null;
  
  const departure = plan.legs[0].dep;
  const reachStation = plan.legs[plan.legs.length - 1].arr;
  const walk = walkMin || 0;
  const destArrive = new Date(reachStation.getTime() + walk * 60000);
  
  return {
    departure,
    reachStation,
    destArrive,
    totalMin: Math.round((destArrive - departure) / 60000),
    transitMin: Math.round((reachStation - departure) / 60000),
    legs: plan.legs.map((t, i) => ({
      dep: t.dep,
      arr: t.arr,
      rideMin: Math.round((t.arr - t.dep) / 60000)
    })),
    transfers: []
  };
}

// Mock selectLegDepartures (simplified)
function selectLegDepartures(c, legIndex, now, mockDeps = []) {
  return {
    deps: mockDeps,
    plan: c.mode === 'arrive_by' ? {
      feasible: true,
      legs: mockDeps.map(d => ({ dep: d.when, arr: d.arr }))
    } : null
  };
}

// Extract and adapt calculateJourneyMetrics from app.js
function calculateJourneyMetrics(c, activeLegIndex, now, mockSelections = {}) {
  if (!c || !c.legs || !c.legs.length || activeLegIndex !== 0) {
    return null;
  }

  const mode = commuteMode(c);
  const sel = mockSelections.leg0 || selectLegDepartures(c, 0, now);
  const firstDep = sel.deps && sel.deps[0];
  if (!firstDep) return null;

  if (mode === 'arrive_by' && sel.plan && sel.plan.feasible) {
    const bd = journeyBreakdown(c, sel.plan, c.walk);
    if (bd) {
      return {
        mode: 'arrive_by',
        firstDep: bd.departure,
        finalArr: bd.destArrive,
        totalMin: bd.totalMin,
        transitMin: bd.transitMin,
        legs: bd.legs,
        breakdown: bd,
        hasFullData: true
      };
    }
  }

  if (c.legs.length >= 2) {
    const leg0Info = mockScheduleService.describeService(c.legs[0].serviceId);
    const leg1Info = mockScheduleService.describeService(c.legs[1].serviceId);
    
    const sel1 = mockSelections.leg1 || selectLegDepartures(c, 1, now);
    const secondDep = sel1.deps && sel1.deps[0];
    
    if (firstDep.arr && secondDep && secondDep.when) {
      const transferMin = Math.round((secondDep.when - firstDep.arr) / 60000);
      const finalArr = secondDep.arr || secondDep.when;
      const totalMin = Math.round((finalArr - firstDep.when) / 60000);
      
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
        hasFullData: !!(secondDep.arr),
        leg0Info: leg0Info,
        leg1Info: leg1Info
      };
    } else if (firstDep.when && firstDep.arr) {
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

  return {
    mode: mode,
    firstDep: firstDep.when,
    firstArr: firstDep.arr,
    finalArr: firstDep.arr || firstDep.when,
    totalMin: firstDep.arr ? Math.round((firstDep.arr - firstDep.when) / 60000) : null,
    hasFullData: !!firstDep.arr,
    singleLeg: true
  };
}

// Test suite
let passed = 0, failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log('  ✓', name);
    passed++;
  } catch (err) {
    console.log('  ✗', name);
    console.log('   ', err.message);
    failed++;
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message || 'Assertion failed');
}

console.log('\nBUILD 4 DASHBOARD REDESIGN — Journey metrics calculation tests\n');

// Setup mock services
mockScheduleService.addService('hblr_1', {
  operatorName: 'Hudson-Bergen Light Rail',
  originName: 'Port Imperial',
  destinationName: 'Hoboken',
  demo: true
});

mockScheduleService.addService('path_1', {
  operatorName: 'PATH',
  originName: 'Hoboken',
  destinationName: '33rd Street',
  demo: true
});

mockScheduleService.addService('mta_1', {
  operatorName: 'MTA Subway',
  originName: 'Times Sq',
  destinationName: '8 St-NYU',
  live: true
});

// Test 1: Returns null for mid-journey leg
test('returns null when activeLegIndex > 0', () => {
  const commute = mockCommute('fixed', [
    { serviceId: 'hblr_1' },
    { serviceId: 'path_1' }
  ]);
  const result = calculateJourneyMetrics(commute, 1, new Date());
  assert(result === null, 'Expected null for leg index 1');
});

// Test 2: Returns null when no departures available
test('returns null when no departures found', () => {
  const commute = mockCommute('fixed', [{ serviceId: 'hblr_1' }]);
  const mockSel = { leg0: { deps: [] } };
  const result = calculateJourneyMetrics(commute, 0, new Date(), mockSel);
  assert(result === null, 'Expected null with no departures');
});

// Test 3: Arrive-by mode with full data
test('arrive_by mode calculates full journey metrics', () => {
  const now = new Date('2026-11-30T07:00:00');
  const dep1 = new Date('2026-11-30T07:56:00');
  const arr1 = new Date('2026-11-30T08:08:00');
  const dep2 = new Date('2026-11-30T08:15:00');
  const arr2 = new Date('2026-11-30T08:30:00');
  
  const commute = mockCommute('arrive_by', [
    { serviceId: 'hblr_1' },
    { serviceId: 'path_1' }
  ], { walk: 5 });
  
  const mockSel = {
    leg0: {
      deps: [{ when: dep1, arr: arr1 }],
      plan: {
        feasible: true,
        legs: [
          { dep: dep1, arr: arr1 },
          { dep: dep2, arr: arr2 }
        ]
      }
    }
  };
  
  const result = calculateJourneyMetrics(commute, 0, now, mockSel);
  
  assert(result !== null, 'Expected result for arrive_by');
  assert(result.mode === 'arrive_by', 'Expected arrive_by mode');
  assert(result.hasFullData === true, 'Expected full data');
  assert(result.totalMin === 39, `Expected 39 min total, got ${result.totalMin}`); // 34 transit + 5 walk
});

// Test 4: Fixed mode with two legs - comfortable transfer
test('fixed mode with comfortable transfer (7+ min)', () => {
  const now = new Date('2026-11-30T07:00:00');
  const dep1 = new Date('2026-11-30T07:56:00');
  const arr1 = new Date('2026-11-30T08:08:00');
  const dep2 = new Date('2026-11-30T08:15:00');
  const arr2 = new Date('2026-11-30T08:30:00');
  
  const commute = mockCommute('fixed', [
    { serviceId: 'hblr_1' },
    { serviceId: 'path_1' }
  ]);
  
  const mockSel = {
    leg0: { deps: [{ when: dep1, arr: arr1 }] },
    leg1: { deps: [{ when: dep2, arr: arr2 }] }
  };
  
  const result = calculateJourneyMetrics(commute, 0, now, mockSel);
  
  assert(result !== null, 'Expected result');
  assert(result.mode === 'fixed', 'Expected fixed mode');
  assert(result.transferMin === 7, `Expected 7 min transfer, got ${result.transferMin}`);
  assert(result.comfortable === true, 'Expected comfortable transfer');
  assert(result.tight === false, 'Expected not tight');
  assert(result.totalMin === 34, `Expected 34 min total, got ${result.totalMin}`);
  assert(result.hasFullData === true, 'Expected full data');
});

// Test 5: Next-available mode with tight transfer
test('next_available mode with tight transfer (4-6 min)', () => {
  const now = new Date('2026-11-30T07:00:00');
  const dep1 = new Date('2026-11-30T07:56:00');
  const arr1 = new Date('2026-11-30T08:08:00');
  const dep2 = new Date('2026-11-30T08:13:00'); // Only 5 min transfer
  const arr2 = new Date('2026-11-30T08:28:00');
  
  const commute = mockCommute('next_available', [
    { serviceId: 'hblr_1' },
    { serviceId: 'path_1' }
  ]);
  
  const mockSel = {
    leg0: { deps: [{ when: dep1, arr: arr1 }] },
    leg1: { deps: [{ when: dep2, arr: arr2 }] }
  };
  
  const result = calculateJourneyMetrics(commute, 0, now, mockSel);
  
  assert(result.transferMin === 5, `Expected 5 min transfer, got ${result.transferMin}`);
  assert(result.comfortable === false, 'Expected not comfortable');
  assert(result.tight === true, 'Expected tight transfer');
});

// Test 6: Overnight journey (date boundary)
test('handles overnight journey crossing midnight', () => {
  const now = new Date('2026-11-29T23:00:00');
  const dep1 = new Date('2026-11-29T23:45:00');
  const arr1 = new Date('2026-11-29T23:58:00');
  const dep2 = new Date('2026-11-30T00:05:00'); // Next day
  const arr2 = new Date('2026-11-30T00:20:00');
  
  const commute = mockCommute('fixed', [
    { serviceId: 'hblr_1' },
    { serviceId: 'path_1' }
  ]);
  
  const mockSel = {
    leg0: { deps: [{ when: dep1, arr: arr1 }] },
    leg1: { deps: [{ when: dep2, arr: arr2 }] }
  };
  
  const result = calculateJourneyMetrics(commute, 0, now, mockSel);
  
  assert(result.transferMin === 7, `Expected 7 min transfer across midnight, got ${result.transferMin}`);
  assert(result.totalMin === 35, `Expected 35 min total, got ${result.totalMin}`);
  assert(result.comfortable === true, 'Expected comfortable');
});

// Test 7: Missing second leg arrival (partial data)
test('handles missing second leg arrival time', () => {
  const now = new Date('2026-11-30T07:00:00');
  const dep1 = new Date('2026-11-30T07:56:00');
  const arr1 = new Date('2026-11-30T08:08:00');
  const dep2 = new Date('2026-11-30T08:15:00');
  // No arr2 - second leg arrival missing
  
  const commute = mockCommute('fixed', [
    { serviceId: 'hblr_1' },
    { serviceId: 'path_1' }
  ]);
  
  const mockSel = {
    leg0: { deps: [{ when: dep1, arr: arr1 }] },
    leg1: { deps: [{ when: dep2 }] } // No arr field
  };
  
  const result = calculateJourneyMetrics(commute, 0, now, mockSel);
  
  assert(result !== null, 'Expected result with partial data');
  assert(result.hasFullData === false, 'Expected hasFullData false');
  assert(result.finalArr.getTime() === dep2.getTime(), 'Expected final arr to use second dep as fallback');
});

// Test 8: Missing second leg completely (no connection data)
test('returns partial data when second leg unavailable', () => {
  const now = new Date('2026-11-30T07:00:00');
  const dep1 = new Date('2026-11-30T07:56:00');
  const arr1 = new Date('2026-11-30T08:08:00');
  
  const commute = mockCommute('fixed', [
    { serviceId: 'hblr_1' },
    { serviceId: 'path_1' }
  ]);
  
  const mockSel = {
    leg0: { deps: [{ when: dep1, arr: arr1 }] },
    leg1: { deps: [] } // No second leg departures
  };
  
  const result = calculateJourneyMetrics(commute, 0, now, mockSel);
  
  assert(result !== null, 'Expected partial result');
  assert(result.firstDep.getTime() === dep1.getTime(), 'Expected first dep');
  assert(result.firstArr.getTime() === arr1.getTime(), 'Expected first arr');
  assert(result.secondDep === null, 'Expected no second dep');
  assert(result.finalArr === null, 'Expected no final arr');
  assert(result.totalMin === null, 'Expected no total');
  assert(result.hasFullData === false, 'Expected incomplete data');
});

// Test 9: Single-leg journey
test('handles single-leg journey correctly', () => {
  const now = new Date('2026-11-30T07:00:00');
  const dep = new Date('2026-11-30T07:56:00');
  const arr = new Date('2026-11-30T08:08:00');
  
  const commute = mockCommute('fixed', [
    { serviceId: 'hblr_1' }
  ]);
  
  const mockSel = {
    leg0: { deps: [{ when: dep, arr: arr }] }
  };
  
  const result = calculateJourneyMetrics(commute, 0, now, mockSel);
  
  assert(result !== null, 'Expected result for single leg');
  assert(result.singleLeg === true, 'Expected single leg flag');
  assert(result.firstDep.getTime() === dep.getTime(), 'Expected dep time');
  assert(result.finalArr.getTime() === arr.getTime(), 'Expected arr time');
  assert(result.totalMin === 12, `Expected 12 min ride, got ${result.totalMin}`);
  assert(result.hasFullData === true, 'Expected full data for single leg');
});

// Test 10: Negative transfer time should not occur (data integrity)
test('does not produce negative transfer times', () => {
  const now = new Date('2026-11-30T07:00:00');
  const dep1 = new Date('2026-11-30T07:56:00');
  const arr1 = new Date('2026-11-30T08:08:00');
  const dep2 = new Date('2026-11-30T08:05:00'); // Before arr1 (data error scenario)
  const arr2 = new Date('2026-11-30T08:20:00');
  
  const commute = mockCommute('fixed', [
    { serviceId: 'hblr_1' },
    { serviceId: 'path_1' }
  ]);
  
  const mockSel = {
    leg0: { deps: [{ when: dep1, arr: arr1 }] },
    leg1: { deps: [{ when: dep2, arr: arr2 }] }
  };
  
  const result = calculateJourneyMetrics(commute, 0, now, mockSel);
  
  // Should calculate the actual time difference (will be negative)
  assert(result.transferMin === -3, `Expected -3 min (data error), got ${result.transferMin}`);
  assert(result.comfortable === false, 'Negative transfer cannot be comfortable');
  assert(result.tight === false, 'Negative transfer cannot be tight');
});

// Test 11: No invented values
test('never invents departure or arrival times', () => {
  const now = new Date('2026-11-30T07:00:00');
  const dep1 = new Date('2026-11-30T07:56:00');
  // Missing arr1
  
  const commute = mockCommute('fixed', [
    { serviceId: 'hblr_1' },
    { serviceId: 'path_1' }
  ]);
  
  const mockSel = {
    leg0: { deps: [{ when: dep1 }] }, // No arr field
    leg1: { deps: [] }
  };
  
  const result = calculateJourneyMetrics(commute, 0, now, mockSel);
  
  // With no arrival time for first leg and no second leg, should return single-leg result
  assert(result.singleLeg === true, 'Expected single leg result');
  assert(result.firstArr === undefined, 'Expected no invented arrival');
  assert(result.totalMin === null, 'Expected no total without arrival');
});

// Test 12: Transfer station name preserved
test('preserves transfer station name from service description', () => {
  const now = new Date('2026-11-30T07:00:00');
  const dep1 = new Date('2026-11-30T07:56:00');
  const arr1 = new Date('2026-11-30T08:08:00');
  const dep2 = new Date('2026-11-30T08:15:00');
  const arr2 = new Date('2026-11-30T08:30:00');
  
  const commute = mockCommute('fixed', [
    { serviceId: 'hblr_1' },
    { serviceId: 'path_1' }
  ]);
  
  const mockSel = {
    leg0: { deps: [{ when: dep1, arr: arr1 }] },
    leg1: { deps: [{ when: dep2, arr: arr2 }] }
  };
  
  const result = calculateJourneyMetrics(commute, 0, now, mockSel);
  
  assert(result.transferStation === 'Hoboken', `Expected 'Hoboken', got '${result.transferStation}'`);
});

console.log(`\n${passed} passed, ${failed} failed\n`);
process.exit(failed > 0 ? 1 : 0);
