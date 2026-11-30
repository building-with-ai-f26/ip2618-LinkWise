// CHECK 3: Migration safety tests
//
// Test scenarios:
// 1. Existing user with customized sample commutes
// 2. User who previously deleted a sample
// 3. User with no saved commutes
// 4. Verify no overwrites, duplicates, or resurrections

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const mockSchedule = JSON.parse(fs.readFileSync(path.join(root, 'docs/app/data/mock_schedule.json'), 'utf8'));
const appSrc = fs.readFileSync(path.join(root, 'docs/app/app.js'), 'utf8')
  + '\n;Object.assign(globalThis, { ScheduleService, loadCommutes, saveCommutes, getCommutes: () => commutes, setCommutes: (a) => { commutes = a; }, PERSONAL_SAMPLE_IDS });';

function createSandbox() {
  const storage = {};
  const noop = () => {};
  const fakeEl = () => ({
    innerHTML: '', className: '', style: {}, classList: { add: noop, remove: noop, contains: () => false },
    addEventListener: noop, querySelectorAll: () => [], querySelector: () => null,
    appendChild: noop, insertBefore: noop, scrollIntoView: noop, setAttribute: noop,
    getAttribute: () => null, closest: () => null, textContent: ''
  });
  
  const sandbox = {
    console: { log: () => {}, error: () => {} },
    document: {
      getElementById: () => fakeEl(),
      querySelector: () => fakeEl(),
      createElement: () => fakeEl(),
      body: fakeEl()
    },
    localStorage: {
      getItem: k => (k in storage ? storage[k] : null),
      setItem: (k, v) => { storage[k] = String(v); },
      removeItem: k => { delete storage[k]; },
      _storage: storage
    },
    setInterval: () => 0,
    clearInterval: noop,
    setTimeout: () => 0,
    clearTimeout: noop,
    TextDecoder: globalThis.TextDecoder,
    Buffer,
    fetch: async () => ({ ok: true, status: 200, json: async () => mockSchedule }),
    Date, Math, JSON, Array, Object,
    showToast: () => {}
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(appSrc, sandbox, { filename: 'app.js' });
  
  return sandbox;
}

console.log('\n=== CHECK 3: MIGRATION SAFETY ===\n');

console.log('Scenario 1: Existing user with customized sample commutes');
{
  const sb = createSandbox();
  sb.ScheduleService.init(mockSchedule);
  
  // Simulate old state: personal samples saved and customized
  sb.localStorage.setItem('linkwise_commutes_v1', JSON.stringify([
    {
      id: 'morning_to_nyu',
      name: 'My Morning Commute (Customized)', // User edited the name
      recurringDays: [1, 3, 5], // User changed from weekdays to MWF
      legs: [{ serviceId: 'hblr_port_imperial_to_hoboken', preferredTime: '08:00' }]
    },
    {
      id: 'evening_home',
      name: 'Evening Return',
      recurringDays: [1, 2, 3, 4, 5],
      legs: [{ serviceId: 'path_9th_to_hoboken', preferredTime: '17:00' }]
    },
    {
      id: 'cmt_user123',
      name: 'User Created Journey',
      recurringDays: [6], // Saturday
      legs: [{ serviceId: 'mta_times_sq_1_downtown', preferredTime: 'next' }]
    }
  ]));
  
  sb.loadCommutes();
  const commutes = sb.getCommutes();
  
  const morningMigrated = commutes.find(c => c.name === 'My Morning Commute (Customized)');
  const eveningMigrated = commutes.find(c => c.name === 'Evening Return');
  const userCreated = commutes.find(c => c.id === 'cmt_user123');
  const noOldIds = !commutes.some(c => c.id === 'morning_to_nyu' || c.id === 'evening_home');
  
  console.log('  ' + (morningMigrated ? '✓' : '✗') + ' Morning commute preserved with customizations');
  console.log('    Name:', morningMigrated?.name);
  console.log('    Days:', morningMigrated?.recurringDays);
  console.log('    New ID:', morningMigrated?.id !== 'morning_to_nyu' ? 'yes' : 'no');
  console.log('  ' + (eveningMigrated ? '✓' : '✗') + ' Evening commute preserved');
  console.log('  ' + (userCreated ? '✓' : '✗') + ' User-created commute unchanged');
  console.log('  ' + (noOldIds ? '✓' : '✗') + ' Old sample IDs removed');
  console.log('  ' + (commutes.length === 4 ? '✓' : '✗') + ' Total commutes: ' + commutes.length + ' (2 migrated + 1 user + 1 demo)');
  
  if (!morningMigrated || !eveningMigrated || !userCreated || !noOldIds || commutes.length !== 4) {
    console.log('  ❌ FAIL: Migration did not preserve customizations correctly');
    process.exit(1);
  }
}

console.log('\nScenario 2: User who previously deleted a personal sample');
{
  const sb = createSandbox();
  sb.ScheduleService.init(mockSchedule);
  
  // User had the samples, deleted morning_to_nyu, kept evening_home
  sb.localStorage.setItem('linkwise_commutes_v1', JSON.stringify([
    {
      id: 'evening_home',
      name: 'Evening Home',
      recurringDays: [1, 2, 3, 4, 5],
      legs: [{ serviceId: 'path_9th_to_hoboken', preferredTime: '17:12' }]
    }
  ]));
  
  // Seeded key marks both as previously seeded (even though user deleted one)
  sb.localStorage.setItem('linkwise_seeded_samples_v1', JSON.stringify(['morning_to_nyu', 'evening_home', 'live_api_demo']));
  
  sb.loadCommutes();
  const commutes = sb.getCommutes();
  
  const hasEvening = commutes.some(c => c.name === 'Evening Home');
  const noMorning = !commutes.find(c => c.name && c.name.includes('Morning'));
  const count = commutes.filter(c => !c.demo).length;
  
  console.log('  ' + (hasEvening ? '✓' : '✗') + ' Kept commute (evening) is migrated');
  console.log('  ' + (noMorning ? '✓' : '✗') + ' Deleted commute (morning) NOT resurrected');
  console.log('  ' + (count === 1 ? '✓' : '✗') + ' Only 1 user commute present (not 2)');
  
  if (!hasEvening || !noMorning || count !== 1) {
    console.log('  ❌ FAIL: Migration resurrected deleted sample');
    process.exit(1);
  }
}

console.log('\nScenario 3: User with no saved commutes (first-time visitor)');
{
  const sb = createSandbox();
  sb.ScheduleService.init(mockSchedule);
  
  // Fresh browser: no localStorage
  sb.loadCommutes();
  const commutes = sb.getCommutes();
  
  const userCommutes = commutes.filter(c => !c.demo);
  const hasDemo = commutes.some(c => c.demo && c.id === 'live_api_demo');
  
  console.log('  ' + (userCommutes.length === 0 ? '✓' : '✗') + ' No user commutes created');
  console.log('  ' + (hasDemo ? '✓' : '✗') + ' Demo commute seeded');
  console.log('  ' + (commutes.length === 1 ? '✓' : '✗') + ' Total: ' + commutes.length + ' (only demo)');
  
  if (userCommutes.length !== 0 || !hasDemo || commutes.length !== 1) {
    console.log('  ❌ FAIL: Fresh visitor got unwanted commutes');
    process.exit(1);
  }
}

console.log('\nScenario 4: Migration runs only once (idempotence)');
{
  const sb = createSandbox();
  sb.ScheduleService.init(mockSchedule);
  
  // Simulate user with old samples
  sb.localStorage.setItem('linkwise_commutes_v1', JSON.stringify([
    { id: 'morning_to_nyu', name: 'Morning', recurringDays: [1], legs: [] }
  ]));
  
  // First load: migration happens
  sb.loadCommutes();
  const afterFirst = sb.getCommutes();
  const migratedId = afterFirst[0]?.id;
  
  console.log('  First load: migrated ID =', migratedId);
  console.log('  First load commutes:', afterFirst.map(c => ({ id: c.id, name: c.name })));
  console.log('  First load localStorage keys:', Object.keys(sb.localStorage._storage));
  console.log('  First load COMMUTES_KEY:', sb.localStorage.getItem('linkwise_commutes_v1')?.substring(0, 100) + '...');
  
  // Reload: migration should NOT run again
  const sb2 = createSandbox();
  sb2.ScheduleService.init(mockSchedule);
  
  // Copy the localStorage from first load
  const copiedStorage = JSON.parse(JSON.stringify(sb.localStorage._storage));
  Object.keys(copiedStorage).forEach(k => {
    sb2.localStorage.setItem(k, copiedStorage[k]);
  });
  console.log('  Second load localStorage keys:', Object.keys(sb2.localStorage._storage));
  console.log('  Second load COMMUTES_KEY:', sb2.localStorage.getItem('linkwise_commutes_v1')?.substring(0, 100) + '...');
  
  sb2.loadCommutes();
  const afterSecond = sb2.getCommutes();
  const secondId = afterSecond.find(c => c.name === 'Morning')?.id;
  
  console.log('  Second load: ID =', secondId);
  console.log('  Second load commutes:', afterSecond.map(c => ({ id: c.id, name: c.name })));
  console.log('  First load count:', afterFirst.length, 'Second load count:', afterSecond.length);
  console.log('  ' + (migratedId === secondId ? '✓' : '✗') + ' ID unchanged (migration ran only once)');
  console.log('  ' + (afterSecond.length === afterFirst.length ? '✓' : '✗') + ' No duplicates created');
  
  if (migratedId !== secondId || afterSecond.length !== afterFirst.length) {
    console.log('  ❌ FAIL: Migration ran multiple times or created duplicates');
    process.exit(1);
  }
}

console.log('\nScenario 5: User with both old samples and new user-created commutes');
{
  const sb = createSandbox();
  sb.ScheduleService.init(mockSchedule);
  
  sb.localStorage.setItem('linkwise_commutes_v1', JSON.stringify([
    { id: 'morning_to_nyu', name: 'Morning', recurringDays: [1,2,3,4,5], legs: [] },
    { id: 'evening_home', name: 'Evening', recurringDays: [1,2,3,4,5], legs: [] },
    { id: 'cmt_new1', name: 'My Route 1', recurringDays: [6], legs: [] },
    { id: 'cmt_new2', name: 'My Route 2', recurringDays: [0], legs: [] }
  ]));
  
  sb.loadCommutes();
  const commutes = sb.getCommutes();
  
  const noOldIds = !commutes.some(c => ['morning_to_nyu', 'evening_home'].includes(c.id));
  const hasMorning = commutes.some(c => c.name === 'Morning');
  const hasEvening = commutes.some(c => c.name === 'Evening');
  const hasRoute1 = commutes.find(c => c.id === 'cmt_new1');
  const hasRoute2 = commutes.find(c => c.id === 'cmt_new2');
  const total = commutes.length;
  
  console.log('  ' + (noOldIds ? '✓' : '✗') + ' Old sample IDs removed');
  console.log('  ' + (hasMorning ? '✓' : '✗') + ' Morning (migrated) present');
  console.log('  ' + (hasEvening ? '✓' : '✗') + ' Evening (migrated) present');
  console.log('  ' + (hasRoute1 ? '✓' : '✗') + ' User Route 1 unchanged (ID: ' + hasRoute1?.id + ')');
  console.log('  ' + (hasRoute2 ? '✓' : '✗') + ' User Route 2 unchanged (ID: ' + hasRoute2?.id + ')');
  console.log('  ' + (total === 5 ? '✓' : '✗') + ' Total: ' + total + ' (2 migrated + 2 user + 1 demo)');
  
  if (!noOldIds || !hasMorning || !hasEvening || !hasRoute1 || !hasRoute2 || total !== 5) {
    console.log('  ❌ FAIL: Mixed migration failed');
    process.exit(1);
  }
}

console.log('\n=== MIGRATION SAFETY: ALL TESTS PASSED ✅ ===\n');
