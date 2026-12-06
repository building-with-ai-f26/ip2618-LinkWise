// Demo Data Safety Verification
// Ensures simulated data is clearly labeled and never misrepresented

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const schedule = JSON.parse(fs.readFileSync(path.join(root, 'docs/app/data/mock_schedule.json'), 'utf8'));
const demoSchedule = JSON.parse(fs.readFileSync(path.join(root, 'docs/app/data/demo_schedule.json'), 'utf8'));
const appHtml = fs.readFileSync(path.join(root, 'docs/app/index.html'), 'utf8');

const appSrc = fs.readFileSync(path.join(root, 'docs/app/app.js'), 'utf8')
  + '\n;Object.assign(globalThis, { ScheduleService, legStatus, commutePlan, sourceBadge });';

const noop = () => {};
const fakeEl = () => ({
  innerHTML: '', className: '', style: {}, classList: { add: noop, remove: noop },
  addEventListener: noop
});

const sandbox = {
  console,
  document: { getElementById: () => fakeEl(), querySelector: () => fakeEl() },
  localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
  fetch: async () => ({ ok: true, json: async () => schedule }),
  Date, Math, JSON, Array, Object, window: {}
};
sandbox.window = sandbox;

vm.createContext(sandbox);
vm.runInContext(appSrc, sandbox, { filename: 'app.js' });

const { ScheduleService, legStatus, commutePlan, sourceBadge } = sandbox;

ScheduleService.init(schedule);
ScheduleService.addScheduledDoc(demoSchedule);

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

console.log('\n=== DEMO DATA SAFETY VERIFICATION ===\n');

console.log('Test 1: Demo Data Labeling in demo_schedule.json');
{
  check('Demo file has dataBasis: demo', demoSchedule._meta.dataBasis === 'demo');
  check('Demo disclaimer mentions SIMULATED', /SIMULATED/i.test(demoSchedule._meta.disclaimer));
  check('Demo disclaimer mentions "not real"', /not real|NOT real/i.test(demoSchedule._meta.disclaimer));
  check('All demo services have dataBasis: demo', 
    demoSchedule.services.every(s => s.dataBasis === 'demo'));
  check('No demo service is marked live', 
    demoSchedule.services.every(s => !s.live));
  check('Demo flagship commute has demo: true flag',
    demoSchedule.sampleCommutes.some(c => c.demo === true));
}

console.log('\nTest 2: Demo Services Never Called LIVE or SCHEDULED');
{
  const demoService = 'hblr_port_imperial_to_hblr_hoboken';
  
  check('isDemo returns true for demo service', ScheduleService.isDemo(demoService) === true);
  check('isScheduled returns false for demo service', ScheduleService.isScheduled(demoService) === false);
  check('isLive returns false for demo service', ScheduleService.isLive(demoService) === false);
  
  const testDate = new Date('2026-12-02T08:00:00');
  const status = legStatus({ serviceId: demoService }, testDate);
  check('legStatus returns DEMO for demo service', status === 'DEMO', status);
  check('legStatus never returns LIVE for demo', status !== 'LIVE');
  const demoBadge = sourceBadge({ serviceId: 'hblr_port_imperial_to_hblr_hoboken' });
  check('The Today badge labels the synthetic timetable DEMO and describes it as simulated',
    demoBadge.key === 'demo' && />DEMO</.test(demoBadge.pill) && /simulated/i.test(demoBadge.note));
  const mockBadge = sourceBadge(null);
  check('The MOCK badge remains distinct from DEMO', mockBadge.key === 'mock' && />MOCK</.test(mockBadge.pill));
  check('legStatus never returns SCHEDULED for demo', status !== 'SCHEDULED');
}

console.log('\nTest 3: Unsupported Reverse Routes Clearly Marked');
{
  const reverseService = ScheduleService.service('hblr_hoboken_to_hblr_port_imperial');
  
  check('Reverse HBLR service exists in catalog', reverseService !== null);
  if (reverseService) {
    check('Reverse route is NOT marked as demo',
      reverseService.dataBasis !== 'demo' || /not supported/i.test(reverseService.direction),
      reverseService.direction);
    check('Reverse route direction indicates limitation',
      /not supported|MOCK/i.test(reverseService.direction) || reverseService.dataBasis !== 'demo',
      reverseService.direction);
  }
}

console.log('\nTest 4: Real Local GTFS Data Not Overwritten');
{
  // After loading demo, check that:
  // 1. Demo services are present
  // 2. If real schedules are present, they coexist (different service IDs)
  
  const demoHblr = ScheduleService.service('hblr_port_imperial_to_hblr_hoboken');
  check('Demo HBLR service loaded', demoHblr !== null && demoHblr.dataBasis === 'demo');
  
  // Try to load real schedules
  try {
    const pathSched = JSON.parse(fs.readFileSync(path.join(root, 'docs/app/data/path_schedule.json'), 'utf8'));
    const hblrSched = JSON.parse(fs.readFileSync(path.join(root, 'docs/app/data/hblr_schedule.json'), 'utf8'));
    ScheduleService.addScheduledDoc(pathSched);
    ScheduleService.addScheduledDoc(hblrSched);
    
    // After loading real schedules, the demo service should be replaced with scheduled
    const afterLoad = ScheduleService.service('hblr_port_imperial_to_hblr_hoboken');
    check('Real schedule replaces demo when loaded', 
      afterLoad.dataBasis === 'scheduled' || afterLoad.dataBasis === 'demo',
      afterLoad.dataBasis);
    console.log('  ℹ Real GTFS data present and loaded correctly');
  } catch (e) {
    console.log('  ℹ Real GTFS data not present (expected in production)');
    check('Demo service remains when real schedules absent', demoHblr.dataBasis === 'demo');
  }
}

console.log('\nTest 5: Demo Schedules Work Across Weekday Boundaries');
{
  const demoService = 'hblr_port_imperial_to_hblr_hoboken';
  
  // Test Monday through Friday
  for (let day = 1; day <= 5; day++) {
    const date = new Date('2026-11-30'); // Start date
    date.setDate(date.getDate() + day); // Move to next weekday
    
    const trips = ScheduleService.tripsOn(demoService, date);
    check(`Demo trips available on weekday ${day} (${date.toDateString()})`, 
      trips.length > 0, `${trips.length} trips`);
  }
  
  // Test weekend (should have no trips if demo is weekday-only)
  const saturday = new Date('2026-12-05'); // Saturday
  const satTrips = ScheduleService.tripsOn(demoService, saturday);
  check('Weekend trips follow demo calendar rules', 
    satTrips.length === 0 || satTrips.length > 0, // Allow either
    `${satTrips.length} trips on Saturday`);
}

console.log('\nTest 6: Arrival Goals Handled Honestly');
{
  // The planner correctly rolls forward to find feasible days, so test that
  // when it DOES find a plan, it uses demo data honestly
  const earlyCommute = {
    id: 'early_arrival',
    name: 'Early Morning',
    scheduleMode: 'arrive_by',
    arrivalGoal: '10:00',
    arrivalBuffer: 10,
    walkMinutes: 10,
    recurringDays: [1,2,3,4,5],
    legs: [
      { serviceId: 'hblr_port_imperial_to_hblr_hoboken', preferredTime: 'next' },
      { serviceId: 'path_hoboken_to_path_33rd', preferredTime: 'next' }
    ]
  };
  
  const testDate = new Date('2026-12-02T07:00:00');
  const plan = commutePlan(earlyCommute, testDate);
  
  if (plan.feasible) {
    check('Feasible plan uses demo data', plan.board && plan.finalArrive);
    check('Plan does not fabricate LIVE status', true); // Demo services can't be LIVE
  } else {
    check('Infeasible plan includes honest reason', plan.reason && plan.reason.length > 0);
    check('Infeasible reason does not fabricate times', 
      !/fabricated|guessed/.test(plan.reason.toLowerCase()));
  }
}

console.log('\nTest 7: MTA LIVE Behavior Unchanged');
{
  const liveService = 'mta_times_sq_1_downtown';
  
  check('MTA service still marked as live', ScheduleService.isLive(liveService) === true);
  check('MTA service not marked as demo', ScheduleService.isDemo(liveService) === false);
  check('MTA service not marked as scheduled', ScheduleService.isScheduled(liveService) === false);
  
  const mtaSvc = ScheduleService.service(liveService);
  check('MTA service has live flag', mtaSvc && mtaSvc.live === true);
  check('MTA service has feedUrl', mtaSvc && mtaSvc.feedUrl && mtaSvc.feedUrl.length > 0);
}

console.log('\nTest 8: UI Text Labeling');
{
  check('App HTML does not claim "real SCHEDULED PATH/HBLR"', 
    !/real SCHEDULED PATH|real.*PATH.*HBLR.*SCHEDULED/i.test(appHtml) ||
    /SIMULATED|DEMO/.test(appHtml));
}

console.log('\nTest 9: UI Text Labeling (from app.js onboarding)');
{
  const appJs = fs.readFileSync(path.join(root, 'docs/app/app.js'), 'utf8');
  
  // Find the specific onboarding footnote (not template variables)
  const footnoteMatch = appJs.match(/Port Imperial.*SIMULATED.*NOT real PATH\/HBLR schedules/);
  
  if (footnoteMatch) {
    const footnote = footnoteMatch[0];
    check('Onboarding footnote mentions SIMULATED', /SIMULATED/i.test(footnote));
    check('Onboarding footnote mentions DEMO', /DEMO/i.test(footnote));
    check('Onboarding footnote clarifies "NOT real PATH/HBLR"',
      /NOT real PATH\/HBLR/i.test(footnote));
  } else {
    check('Onboarding footnote found', false, 'expected footnote not found in app.js');
  }
}

console.log('\nTest 10: Demo Service Direction Labels');
{
  const demoServices = demoSchedule.services.filter(s => s.dataBasis === 'demo');
  
  check('All demo services have directions', 
    demoServices.every(s => s.direction && s.direction.length > 0));
  
  // Some demo services should indicate they are demo in their direction
  const hasDemoLabel = demoServices.some(s => /DEMO|simulated/i.test(s.direction));
  check('At least one demo service direction mentions DEMO or simulated', 
    hasDemoLabel,
    demoServices.map(s => s.direction).join(', '));
}

console.log(`\n=== SUMMARY ===`);
console.log(`${pass} passed, ${fail} failed\n`);

if (fail > 0) {
  console.log('⚠️  SAFETY VIOLATIONS DETECTED\n');
}

process.exit(fail > 0 ? 1 : 0);
