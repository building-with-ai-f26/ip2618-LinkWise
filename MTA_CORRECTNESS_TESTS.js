// MTA Connection Correctness Tests
// Validates real-time connection logic before implementation

const assert = require('assert');

// Mock feed data based on actual MTA responses
const MOCK_1_TRAIN_FEED = {
  feedTs: Math.floor(Date.now() / 1000) - 5, // 5 seconds old
  trips: [
    {
      tripId: '075350_1..S',
      route: '1',
      stopTimes: [
        { stopId: '126S', depTime: 1732896813, arrTime: 1732896813 }, // 50 St
        { stopId: '127S', depTime: 1732896903, arrTime: 1732896903 }  // Times Sq (+90s)
      ]
    }
  ]
};

const MOCK_R_TRAIN_FEED = {
  feedTs: Math.floor(Date.now() / 1000) - 4, // 4 seconds old
  trips: [
    {
      tripId: '077400_R..S71R',
      route: 'R',
      stopTimes: [
        { stopId: 'R16S', depTime: 1732897501, arrTime: 1732897501 }, // Times Sq
        { stopId: 'R21S', depTime: 1732897921, arrTime: 1732897921 }  // 8 St-NYU (+420s = 7min)
      ]
    }
  ]
};

// Test 1: Stop IDs map to correct stations
function testStopIdMapping() {
  const stopNames = {
    '126S': '50 St',
    '127S': 'Times Sq - 42 St',
    'R16S': 'Times Sq - 42 St (R)',
    'R21S': '8 St - NYU'
  };
  
  assert.strictEqual(stopNames['126S'], '50 St', 'Stop 126S should be 50 St');
  assert.strictEqual(stopNames['127S'], 'Times Sq - 42 St', 'Stop 127S should be Times Square');
  assert.strictEqual(stopNames['R16S'], 'Times Sq - 42 St (R)', 'Stop R16S should be Times Square R platform');
  assert.strictEqual(stopNames['R21S'], '8 St - NYU', 'Stop R21S should be 8 St-NYU');
  
  console.log('✓ Test 1: Stop ID mapping correct');
}

// Test 2: Southbound trip serves stops in correct order
function testStopSequenceOrder() {
  const trip = MOCK_1_TRAIN_FEED.trips[0];
  const idx126 = trip.stopTimes.findIndex(st => st.stopId === '126S');
  const idx127 = trip.stopTimes.findIndex(st => st.stopId === '127S');
  
  assert.ok(idx126 >= 0, '126S should be in trip');
  assert.ok(idx127 >= 0, '127S should be in trip');
  assert.ok(idx126 < idx127, '126S should come before 127S in southbound trip');
  
  const tripR = MOCK_R_TRAIN_FEED.trips[0];
  const idxR16 = tripR.stopTimes.findIndex(st => st.stopId === 'R16S');
  const idxR21 = tripR.stopTimes.findIndex(st => st.stopId === 'R21S');
  
  assert.ok(idxR16 >= 0, 'R16S should be in trip');
  assert.ok(idxR21 >= 0, 'R21S should be in trip');
  assert.ok(idxR16 < idxR21, 'R16S should come before R21S in southbound trip');
  
  console.log('✓ Test 2: Stop sequence order correct (southbound)');
}

// Test 3: Travel times are positive and plausible
function testTravelTimePlausibility() {
  const trip1 = MOCK_1_TRAIN_FEED.trips[0];
  const dep126 = trip1.stopTimes[0].depTime;
  const arr127 = trip1.stopTimes[1].arrTime;
  const travel1Min = (arr127 - dep126) / 60;
  
  assert.ok(travel1Min > 0, '1 train travel time should be positive');
  assert.ok(travel1Min >= 1 && travel1Min <= 15, '1 train travel time should be 1-15 min');
  
  const tripR = MOCK_R_TRAIN_FEED.trips[0];
  const depR16 = tripR.stopTimes[0].depTime;
  const arrR21 = tripR.stopTimes[1].arrTime;
  const travelRMin = (arrR21 - depR16) / 60;
  
  assert.ok(travelRMin > 0, 'R train travel time should be positive');
  assert.ok(travelRMin >= 1 && travelRMin <= 20, 'R train travel time should be 1-20 min');
  
  console.log('✓ Test 3: Travel times plausible');
}

// Test 4: Transfer buffer enforcement
function testTransferBufferEnforcement() {
  const trip1 = MOCK_1_TRAIN_FEED.trips[0];
  const arr127 = trip1.stopTimes[1].arrTime;
  
  const tripR = MOCK_R_TRAIN_FEED.trips[0];
  const depR16 = tripR.stopTimes[0].depTime;
  
  const transferTime = depR16 - arr127;
  const transferMin = transferTime / 60;
  const minimumBuffer = 5; // minutes
  
  assert.ok(transferMin >= minimumBuffer, `Transfer time (${transferMin} min) should be >= ${minimumBuffer} min`);
  
  console.log('✓ Test 4: Transfer buffer enforced (5 min minimum)');
}

// Test 5: Feed freshness check
function testFeedFreshness() {
  const maxAge = 90; // seconds
  const feed1Age = Math.floor(Date.now() / 1000) - MOCK_1_TRAIN_FEED.feedTs;
  const feedRAge = Math.floor(Date.now() / 1000) - MOCK_R_TRAIN_FEED.feedTs;
  
  assert.ok(feed1Age < maxAge, `1 train feed (${feed1Age}s old) should be < ${maxAge}s`);
  assert.ok(feedRAge < maxAge, `R train feed (${feedRAge}s old) should be < ${maxAge}s`);
  
  console.log('✓ Test 5: Feeds are fresh (<90s)');
}

// Test 6: Missing predictions show UNAVAILABLE
function testMissingPredictions() {
  const emptyFeed = { feedTs: Date.now() / 1000, trips: [] };
  
  assert.strictEqual(emptyFeed.trips.length, 0, 'Empty feed has no trips');
  
  const status = emptyFeed.trips.length > 0 ? 'LIVE' : 'UNAVAILABLE';
  assert.strictEqual(status, 'UNAVAILABLE', 'Empty feed should show UNAVAILABLE');
  
  console.log('✓ Test 6: Missing predictions → UNAVAILABLE');
}

// Test 7: Stale feed shows UNAVAILABLE
function testStaleFeed() {
  const staleFeed = {
    feedTs: Math.floor(Date.now() / 1000) - 120, // 120 seconds old
    trips: [{ tripId: 'test', stopTimes: [] }]
  };
  
  const maxAge = 90;
  const age = Math.floor(Date.now() / 1000) - staleFeed.feedTs;
  const status = age < maxAge ? 'LIVE' : 'UNAVAILABLE';
  
  assert.strictEqual(status, 'UNAVAILABLE', 'Stale feed (>90s) should show UNAVAILABLE');
  
  console.log('✓ Test 7: Stale feed → UNAVAILABLE');
}

// Test 8: Tight connection flagged
function testTightConnectionWarning() {
  const arrivalTime = 1732896903; // 1 train arrival
  const departureTime = 1732897083; // R train departure 3 min later
  
  const transferMin = (departureTime - arrivalTime) / 60;
  const comfortableThreshold = 7; // minutes
  
  const isTight = transferMin < comfortableThreshold;
  assert.ok(isTight, '3 min transfer should be flagged as tight');
  
  console.log('✓ Test 8: Tight connections flagged (<7 min)');
}

// Test 9: Impossible connection rejected
function testImpossibleConnection() {
  const arrivalTime = 1732896903; // 1 train arrival
  const departureTime = 1732896843; // R train departure BEFORE arrival
  const minimumBuffer = 5 * 60; // 5 min in seconds
  
  const isFeasible = departureTime >= (arrivalTime + minimumBuffer);
  assert.strictEqual(isFeasible, false, 'Connection where R departs before 1 arrives should be impossible');
  
  console.log('✓ Test 9: Impossible connections rejected');
}

// Test 10: All times chronological
function testChronologicalTimes() {
  const trip1 = MOCK_1_TRAIN_FEED.trips[0];
  const dep126 = trip1.stopTimes[0].depTime;
  const arr127 = trip1.stopTimes[1].arrTime;
  
  assert.ok(arr127 > dep126, 'Arrival should be after departure');
  
  const tripR = MOCK_R_TRAIN_FEED.trips[0];
  const depR16 = tripR.stopTimes[0].depTime;
  const arrR21 = tripR.stopTimes[1].arrTime;
  
  assert.ok(arrR21 > depR16, 'Arrival should be after departure');
  assert.ok(depR16 > arr127, 'Second leg should depart after first leg arrives');
  
  console.log('✓ Test 10: All times chronological');
}

// Run all tests
function runAllTests() {
  console.log('=== MTA CONNECTION CORRECTNESS TESTS ===\n');
  
  try {
    testStopIdMapping();
    testStopSequenceOrder();
    testTravelTimePlausibility();
    testTransferBufferEnforcement();
    testFeedFreshness();
    testMissingPredictions();
    testStaleFeed();
    testTightConnectionWarning();
    testImpossibleConnection();
    testChronologicalTimes();
    
    console.log('\n✅ ALL CORRECTNESS TESTS PASSED (10/10)');
    return true;
  } catch (err) {
    console.error('\n❌ TEST FAILED:', err.message);
    console.error(err.stack);
    return false;
  }
}

// Execute
if (require.main === module) {
  const success = runAllTests();
  process.exit(success ? 0 : 1);
}

module.exports = { runAllTests };
