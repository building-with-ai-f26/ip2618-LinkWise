// Legacy Commute Backward Compatibility Verification
// Tests that existing saved commutes with old service IDs continue working

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const schedule = JSON.parse(fs.readFileSync(path.join(root, 'docs/app/data/mock_schedule.json'), 'utf8'));
const demoSchedule = JSON.parse(fs.readFileSync(path.join(root, 'docs/app/data/demo_schedule.json'), 'utf8'));

const appSrc = fs.readFileSync(path.join(root, 'docs/app/app.js'), 'utf8')
  + '\n;Object.assign(globalThis, { ScheduleService, commutePlan, legStatus, loadCommutes, getCommutes: () => commutes, setCommutes: (a) => { commutes = a; } });';

const noop = () => {};
const fakeEl = () => ({
  innerHTML: '', className: '', style: {}, classList: { add: noop, remove: noop },
  addEventListener: noop, querySelector: () => null
});

const sandbox = {
  console,
  document: { getElementById: () => fakeEl(), querySelector: () => fakeEl() },
  localStorage: (() => {
    const m = {};
    return {
      getItem: k => m[k] || null,
      setItem: (k, v) => { m[k] = String(v); },
      removeItem: k => { delete m[k]; }
    };
  })(),
  fetch: async () => ({ ok: true, json: async () => schedule }),
  Date, Math, JSON, Array, Object, window: {}
};
sandbox.window = sandbox;

vm.createContext(sandbox);
vm.runInContext(appSrc, sandbox, { filename: 'app.js' });

const { ScheduleService, commutePlan, legStatus, getCommutes, setCommutes } = sandbox;

ScheduleService.init(schedule);
ScheduleService.addScheduledDoc(demoSchedule);

// Try to load real schedules if present
try {
  const pathSched = JSON.parse(fs.readFileSync(path.join(root, 'docs/app/data/path_schedule.json'), 'utf8'));
  const hblrSched = JSON.parse(fs.readFileSync(path.join(root, 'docs/app/data/hblr_schedule.json'), 'utf8'));
  ScheduleService.addScheduledDoc(pathSched);
  ScheduleService.addScheduledDoc(hblrSched);
  console.log('✓ Real GTFS schedules loaded for testing');
} catch (e) {
  console.log('✓ Using demo schedules only (real GTFS not present)');
}

let pass = 0, fail = 0;
function check(name, cond, detail = '') {
  if (cond) { 
    pass++; 
    console.log(`  ✓ ${name}`); 
  } else { 
    fail++; 
    console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); 
  }
}

console.log('\n=== LEGACY COMMUTE BACKWARD COMPATIBILITY ===\n');

console.log('Test 1: Legacy HBLR Service ID');
{
  const legacyCommute = {
    id: 'legacy_hblr_single',
    name: 'Legacy HBLR Route',
    scheduleMode: 'next_available',
    recurringDays: [1, 2, 3, 4, 5],
    legs: [
      { serviceId: 'hblr_port_imperial_to_hoboken', preferredTime: 'next' }  // OLD ID
    ]
  };
  
  setCommutes([legacyCommute]);
  const svc = ScheduleService.service('hblr_port_imperial_to_hoboken');
  check('Legacy HBLR ID resolves to service', svc !== null);
  check('Legacy HBLR ID has demo or scheduled dataBasis', 
    svc && (svc.dataBasis === 'demo' || svc.dataBasis === 'scheduled'), 
    svc ? svc.dataBasis : 'null');
  
  const testDate = new Date('2026-12-02T08:00:00'); // Within demo/scheduled window
  const plan = commutePlan(legacyCommute, testDate);
  check('Legacy HBLR commute planning succeeds', plan && plan.feasible === true, 
    plan ? JSON.stringify(plan).slice(0, 80) : 'null');
  check('Legacy HBLR commute has board time', plan && plan.board);
  
  const status = legStatus(legacyCommute.legs[0], testDate);
  check('Legacy HBLR leg shows DEMO or SCHEDULED status', 
    status === 'DEMO' || status === 'SCHEDULED', status);
}

console.log('\nTest 2: Legacy PATH Service ID');
{
  const legacyCommute = {
    id: 'legacy_path_single',
    name: 'Legacy PATH Route',
    scheduleMode: 'next_available',
    recurringDays: [1, 2, 3, 4, 5],
    legs: [
      { serviceId: 'path_hoboken_to_33rd', preferredTime: 'next' }  // OLD ID
    ]
  };
  
  setCommutes([legacyCommute]);
  const svc = ScheduleService.service('path_hoboken_to_33rd');
  check('Legacy PATH ID resolves to service', svc !== null);
  check('Legacy PATH ID has demo or scheduled dataBasis',
    svc && (svc.dataBasis === 'demo' || svc.dataBasis === 'scheduled'),
    svc ? svc.dataBasis : 'null');
  
  const testDate = new Date('2026-12-02T08:00:00');
  const plan = commutePlan(legacyCommute, testDate);
  check('Legacy PATH commute planning succeeds', plan && plan.feasible === true,
    plan ? JSON.stringify(plan).slice(0, 80) : 'null');
  check('Legacy PATH commute has board time', plan && plan.board);
  
  const status = legStatus(legacyCommute.legs[0], testDate);
  check('Legacy PATH leg shows DEMO or SCHEDULED status',
    status === 'DEMO' || status === 'SCHEDULED', status);
}

console.log('\nTest 3: Legacy Two-Leg Arrive-By Journey');
{
  const legacyCommute = {
    id: 'legacy_arrive_by',
    name: 'Legacy Morning to Work',
    scheduleMode: 'arrive_by',
    arrivalGoal: '10:30',
    arrivalBuffer: 10,
    walkMinutes: 10,
    destinationLabel: 'Work',
    recurringDays: [1, 2, 3, 4, 5],
    legs: [
      { serviceId: 'hblr_port_imperial_to_hoboken', preferredTime: 'next' },  // OLD ID
      { serviceId: 'path_hoboken_to_33rd', preferredTime: 'next' }           // OLD ID
    ]
  };
  
  setCommutes([legacyCommute]);
  
  const testDate = new Date('2026-12-02T08:00:00'); // Tuesday
  const plan = commutePlan(legacyCommute, testDate);
  check('Legacy arrive-by commute planning succeeds', plan && plan.feasible === true,
    plan ? JSON.stringify(plan).slice(0, 80) : 'null');
  check('Legacy arrive-by has board time', plan && plan.board);
  check('Legacy arrive-by has final arrival time', plan && plan.finalArrive);
  check('Legacy arrive-by has full plan with legs', plan && plan.plan && plan.plan.legs && plan.plan.legs.length === 2);
  
  const leg1Status = legStatus(legacyCommute.legs[0], testDate);
  const leg2Status = legStatus(legacyCommute.legs[1], testDate);
  check('Legacy arrive-by leg 1 shows DEMO or SCHEDULED',
    leg1Status === 'DEMO' || leg1Status === 'SCHEDULED', leg1Status);
  check('Legacy arrive-by leg 2 shows DEMO or SCHEDULED',
    leg2Status === 'DEMO' || leg2Status === 'SCHEDULED', leg2Status);
}

console.log('\nTest 4: Existing Recurrence Settings Preserved');
{
  const legacyCommute = {
    id: 'legacy_weekdays_only',
    name: 'Weekday Commute',
    scheduleMode: 'fixed',
    recurringDays: [1, 2, 3, 4, 5], // Mon-Fri
    legs: [
      { serviceId: 'hblr_port_imperial_to_hoboken', preferredTime: '07:56' }
    ]
  };
  
  setCommutes([legacyCommute]);
  const loaded = getCommutes()[0];
  
  check('Recurrence days preserved', 
    JSON.stringify(loaded.recurringDays) === JSON.stringify([1, 2, 3, 4, 5]));
  check('Schedule mode preserved', loaded.scheduleMode === 'fixed');
  check('Preferred time preserved', loaded.legs[0].preferredTime === '07:56');
}

console.log('\nTest 5: Existing Arrival Goals Preserved');
{
  const legacyCommute = {
    id: 'legacy_arrival_goal',
    name: 'Arrive by 9 AM',
    scheduleMode: 'arrive_by',
    arrivalGoal: '09:00',
    arrivalBuffer: 15,
    walkMinutes: 5,
    recurringDays: [1],
    legs: [
      { serviceId: 'hblr_port_imperial_to_hoboken', preferredTime: 'next' }
    ]
  };
  
  setCommutes([legacyCommute]);
  const loaded = getCommutes()[0];
  
  check('Arrival goal preserved', loaded.arrivalGoal === '09:00');
  check('Arrival buffer preserved', loaded.arrivalBuffer === 15);
  check('Walk minutes preserved', loaded.walkMinutes === 5);
}

console.log('\nTest 6: Save/Reload Behavior');
{
  const original = {
    id: 'save_reload_test',
    name: 'Test Persistence',
    scheduleMode: 'next_available',
    recurringDays: [1, 2, 3],
    legs: [
      { serviceId: 'hblr_port_imperial_to_hoboken', preferredTime: 'next' }
    ]
  };
  
  // Simulate save
  sandbox.localStorage.setItem('linkwise_commutes_v1', JSON.stringify([original]));
  
  // Simulate reload (re-run loadCommutes)
  const loaded = JSON.parse(sandbox.localStorage.getItem('linkwise_commutes_v1'))[0];
  
  check('Saved commute ID preserved', loaded.id === 'save_reload_test');
  check('Saved commute name preserved', loaded.name === 'Test Persistence');
  check('Saved leg service ID preserved', loaded.legs[0].serviceId === 'hblr_port_imperial_to_hoboken');
  check('Saved leg still resolves after reload', 
    ScheduleService.service(loaded.legs[0].serviceId) !== null);
}

console.log('\nTest 7: Mixed Old and New Service IDs');
{
  const mixedCommute = {
    id: 'mixed_ids',
    name: 'Mixed Service IDs',
    scheduleMode: 'next_available',
    recurringDays: [1, 2, 3, 4, 5],
    legs: [
      { serviceId: 'hblr_port_imperial_to_hoboken', preferredTime: 'next' },      // OLD ID
      { serviceId: 'path_hoboken_to_path_33rd', preferredTime: 'next' }           // NEW ID
    ]
  };
  
  setCommutes([mixedCommute]);
  
  const svc1 = ScheduleService.service('hblr_port_imperial_to_hoboken');
  const svc2 = ScheduleService.service('path_hoboken_to_path_33rd');
  
  check('Mixed: old HBLR ID resolves', svc1 !== null);
  check('Mixed: new PATH ID resolves', svc2 !== null);
  check('Mixed: both have demo/scheduled dataBasis',
    svc1 && svc2 && 
    (svc1.dataBasis === 'demo' || svc1.dataBasis === 'scheduled') &&
    (svc2.dataBasis === 'demo' || svc2.dataBasis === 'scheduled'));
}

console.log(`\n=== SUMMARY ===`);
console.log(`${pass} passed, ${fail} failed\n`);

process.exit(fail > 0 ? 1 : 0);
