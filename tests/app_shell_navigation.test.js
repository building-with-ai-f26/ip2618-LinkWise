/**
 * Build 5 Phase 2 — App Shell Navigation Tests
 *
 * Tests the new Today/Commutes/Ask bottom-nav shell against the REAL,
 * unmodified docs/app/app.js (Node vm sandbox), using a fake DOM element
 * stub extended to support the attributes/classes the shell actually reads
 * and writes (classList, setAttribute/getAttribute, style.display).
 *
 * WHY THIS APPROACH: real browser automation (puppeteer/playwright) is not
 * available in this environment (confirmed in earlier Build 5 sessions) and
 * was not installed without separate approval. This is NOT a substitute for
 * manual browser testing of visual rendering, tap targets, or responsive
 * layout -- see BUILD_5_PHASE2_REPORT.md for the exact manual steps. It DOES
 * verify the real navigation state machine (switchTab, initAppShell,
 * first-run detection) executes correctly against real persisted-commute
 * shapes.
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

const appJsPath = path.join(__dirname, '..', 'docs', 'app', 'app.js');
let appJsSource = fs.readFileSync(appJsPath, 'utf8');
const initCallPattern = /\ninit\(\)\.catch\(showFatalError\);\s*$/;
if (!initCallPattern.test(appJsSource)) {
  throw new Error('Expected trailing init() call not found -- app.js structure changed; update this harness.');
}
appJsSource = appJsSource.replace(initCallPattern, '\n');

// A fake DOM element that supports exactly what the real shell code uses:
// classList add/remove/contains/toggle, setAttribute/getAttribute,
// style.display, textContent, and basic event listener registration (each
// registered listener is stored so tests can simulate a real click).
function makeFakeElement(id) {
  const attrs = {};
  const listeners = {};
  let content = '';
  return {
    id,
    _attrs: attrs,
    _listeners: listeners,
    classList: {
      _set: new Set(),
      add(c) { this._set.add(c); },
      remove(c) { this._set.delete(c); },
      toggle(c, force) {
        if (force === undefined) { this._set.has(c) ? this._set.delete(c) : this._set.add(c); }
        else if (force) { this._set.add(c); } else { this._set.delete(c); }
      },
      contains(c) { return this._set.has(c); }
    },
    setAttribute(name, value) { attrs[name] = String(value); },
    getAttribute(name) { return Object.prototype.hasOwnProperty.call(attrs, name) ? attrs[name] : null; },
    addEventListener(evt, fn) { (listeners[evt] = listeners[evt] || []).push(fn); },
    removeEventListener() {},
    click() { (listeners['click'] || []).forEach(fn => fn({ target: this })); },
    style: {},
    innerHTML: '',
    children: [],
    get firstChild() { return this.children[0] || null; },
    get textContent() { return content + this.children.map(child => child.textContent).join(''); },
    set textContent(value) { content = value; this.children = []; },
    value: '',
    appendChild(child) {
      if (child.parentNode) child.parentNode.children = child.parentNode.children.filter(node => node !== child);
      this.children.push(child);
      child.parentNode = this;
    }, insertBefore() {},
    querySelector: () => null, querySelectorAll: () => [],
    focus() {}
  };
}

// Registry of every element id the real app.js's el() helper looks up,
// pre-populated with fake elements supporting the real attributes/classes.
const elementIds = [
  'headerDate', 'headerTitle', 'view-today', 'view-commutes', 'navTodayBtn', 'navCommutesBtn', 'navAskBtn',
  'drawer', 'drawerTitle', 'drawerBody', 'drawerCloseBtn', 'drawerAddBtn',
  'sheet', 'sheetTitle', 'sheetBody', 'commutesScreen',
  'view-ask', 'ask-form', 'ask-scroll', 'ask-context', 'ask-setup', 'copilot-input',
  'copilot-messages', 'copilot-suggestions',
  'dashboard', 'countdown', 'commutesBtn', 'exploreBtn', 'today-ask', 'today-quick-questions',
  'welcomeCreateBtn', 'welcomeSampleBtn', 'demoDirectionBtn', 'changeCommuteBtn'
];
const fakeElements = {};
elementIds.forEach(id => { fakeElements[id] = makeFakeElement(id); });

function fakeDocument() {
  return {
    getElementById: (id) => fakeElements[id] || (id === 'ask-panel' ? null : makeFakeElement(id)),
    createElement: () => makeFakeElement('dynamic'),
    createTextNode: textContent => ({ textContent }),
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
  posthog: undefined
};
vm.createContext(sandbox);
vm.runInContext(appJsSource, sandbox, { filename: 'app.js (sandboxed)' });
vm.runInContext(`
  this.ScheduleService = ScheduleService;
  this.__setCommutes = function(arr) { commutes = arr; };
  this.__getActiveTab = function() { return activeTab; };
  this.__switchTab = function(t) { switchTab(t); };
  this.__initAppShell = function() { initAppShell(); };
`, sandbox);

const mockSchedule = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'docs', 'app', 'data', 'mock_schedule.json'), 'utf8'));
const demoSchedule = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'docs', 'app', 'data', 'demo_schedule.json'), 'utf8'));
sandbox.ScheduleService.init(mockSchedule);
sandbox.ScheduleService.addScheduledDoc(demoSchedule);

console.log('\n=== Build 5 Phase 2: App Shell Navigation Tests (real app.js, sandboxed) ===\n');

// A privacy-safe fictional saved commute (real production service IDs).
const fictionalCommute = {
  id: 'cmt_fictional_shell_test',
  name: 'Fictional Shell Test Commute',
  scheduleMode: 'next_available',
  recurringDays: [1, 2, 3, 4, 5],
  legs: [
    { serviceId: 'hblr_port_imperial_to_hblr_hoboken', preferredTime: 'next' },
    { serviceId: 'path_hoboken_to_path_33rd', preferredTime: 'next' }
  ]
};

console.log('Test 1: Three-tab navigation actually switches views');
{
  sandbox.__setCommutes([fictionalCommute]);
  sandbox.__switchTab('today');
  check('Today tab: view-today is active', fakeElements['view-today'].classList.contains('active'));
  
  sandbox.__switchTab('commutes');
  check('Commutes tab: view-today is no longer active', !fakeElements['view-today'].classList.contains('active'));
  // Build 5 Phase 4: the Commutes tab now shows the dedicated Commutes
  // screen (#view-commutes), not the retired drawer.
  check('Commutes tab: view-commutes is active', fakeElements['view-commutes'].classList.contains('active'));
  
  sandbox.__switchTab('ask');
  check('Ask tab: drawer is closed', !fakeElements['drawer'].classList.contains('open'));
  check('Ask tab: dedicated view is active', fakeElements['view-ask'].classList.contains('active'));
  
  sandbox.__switchTab('today');
  check('Back to Today: Ask view is hidden', !fakeElements['view-ask'].classList.contains('active'));
  check('Back to Today: view-today is active again', fakeElements['view-today'].classList.contains('active'));
}

console.log('\nTest 2: Active tab state (aria-selected) is correct and mutually exclusive');
{
  sandbox.__switchTab('commutes');
  check('Commutes nav button: aria-selected=true', fakeElements['navCommutesBtn'].getAttribute('aria-selected') === 'true');
  check('Today nav button: aria-selected=false', fakeElements['navTodayBtn'].getAttribute('aria-selected') === 'false');
  check('Ask nav button: aria-selected=false', fakeElements['navAskBtn'].getAttribute('aria-selected') === 'false');
  
  sandbox.__switchTab('ask');
  check('Ask nav button: aria-selected=true', fakeElements['navAskBtn'].getAttribute('aria-selected') === 'true');
  check('Commutes nav button: aria-selected=false (exclusive)', fakeElements['navCommutesBtn'].getAttribute('aria-selected') === 'false');
}

console.log('\nTest 3: Header updates per tab without inventing live data');
{
  sandbox.__switchTab('today');
  const todayTitle = fakeElements['headerTitle'].textContent;
  check('Today header is a time-of-day greeting (no "On time"/live claim)', 
    ['Good morning', 'Good afternoon', 'Good evening'].includes(todayTitle));
  check('Header date is populated', fakeElements['headerDate'].textContent.length > 0);
  
  sandbox.__switchTab('commutes');
  check('Commutes header title is page-specific, not a greeting', fakeElements['headerTitle'].textContent === 'Your commutes');
  
  sandbox.__switchTab('ask');
  check('Ask header title is page-specific, not a greeting', fakeElements['headerTitle'].textContent === 'Commute assistant');
}

console.log('\nTest 4: State preservation across tab switches (nothing is destroyed/reset)');
{
  sandbox.__setCommutes([fictionalCommute]);
  sandbox.commutes = [fictionalCommute];
  // Simulate real session state the rider has already established.
  const before = { activeCommuteId: 'cmt_fictional_shell_test' };
  vm.runInContext(`activeCommuteId = 'cmt_fictional_shell_test'; activeLegIndex = 1; legBoarded = [{when: new Date(), arr: new Date()}];`, sandbox);
  
  sandbox.__switchTab('commutes');
  sandbox.__switchTab('ask');
  sandbox.__switchTab('today');
  
  const activeCommuteIdAfter = vm.runInContext('activeCommuteId', sandbox);
  const activeLegIndexAfter = vm.runInContext('activeLegIndex', sandbox);
  const legBoardedAfter = vm.runInContext('legBoarded', sandbox);
  check('activeCommuteId survives tab switching', activeCommuteIdAfter === 'cmt_fictional_shell_test');
  check('activeLegIndex survives tab switching', activeLegIndexAfter === 1);
  check('legBoarded progress survives tab switching', Array.isArray(legBoardedAfter) && legBoardedAfter.length === 1);
}

console.log('\nTest 5: First-run (no saved commute) opens the Today welcome');
{
  sandbox.__setCommutes([]); // no saved commutes at all
  sandbox.__initAppShell();
  check('No saved commutes -> lands on Today', sandbox.__getActiveTab() === 'today');
  check('No saved commutes -> view-today is active (welcome visible)', fakeElements['view-today'].classList.contains('active'));
}

console.log('\nTest 6: Existing saved commute compatibility -- lands on Today, not Commutes');
{
  sandbox.__setCommutes([fictionalCommute]);
  sandbox.__initAppShell();
  check('With a saved (non-demo) commute -> lands on the Today tab', sandbox.__getActiveTab() === 'today');
  check('With a saved commute -> view-today is active', fakeElements['view-today'].classList.contains('active'));
}

console.log('\nTest 7: A demo-only commute (e.g. the MTA LIVE demo) still counts as "no real saved commute"');
{
  const demoOnly = { id: 'live_api_demo', name: 'Explore Live Trains (MTA Demo)', demo: true, recurringDays: [0,1,2,3,4,5,6], legs: [{ serviceId: 'mta_times_sq_1_downtown', preferredTime: 'next' }] };
  sandbox.__setCommutes([demoOnly]);
  sandbox.__initAppShell();
  check('Only a demo commute saved -> still treated as first-run (Today welcome)', sandbox.__getActiveTab() === 'today');
}

console.log('\nPhase 5: Ask context, responses, and transcript');
{
  const copilotSource = fs.readFileSync(path.join(__dirname, '../docs/app/connection_copilot.js'), 'utf8');
  vm.runInContext(copilotSource, sandbox);
  const now = new Date(2025, 0, 14, 7);
  const todayDeparture = vm.runInContext('selectLegDepartures', sandbox);
  const askContext = vm.runInContext('askJourneyContext', sandbox);
  const clock = vm.runInContext('fmtClock', sandbox);
  const context = askContext(fictionalCommute, 0, now);
  const expectedDeparture = todayDeparture(fictionalCommute, 0, now).deps[0].when;
  check('Ask opening uses the same departure as Today with a DEMO label',
    context.text.includes(clock(expectedDeparture)) && context.text.includes('DEMO'));
  check('Ask opening offers the supported PATH prompt for a route with one PATH leg',
    context.suggestions.includes('I missed the PATH'));
  const singleLeg = { ...fictionalCommute, legs: [fictionalCommute.legs[0]] };
  check('Ask omits the PATH prompt on a route without PATH', !askContext(singleLeg, 0, now).suggestions.includes('I missed the PATH'));
  const unavailable = { ...fictionalCommute, legs: [{ serviceId: 'test-missing-service' }] };
  check('Missing schedule shows UNAVAILABLE and no fabricated departure',
    askContext(unavailable, 0, now).text.endsWith('UNAVAILABLE\nNo eligible departure is available.'));
  const live = { ...fictionalCommute, legs: [{ serviceId: 'mta_times_sq_1_downtown' }] };
  check('An unverified MTA departure is not labeled LIVE', !/\bLIVE ·/.test(askContext(live, 0, now).text));
  const saturday = new Date(2025, 0, 18, 7);
  check('Ask skips missed-train prompts outside the engine’s weekday scope',
    !askContext(fictionalCommute, 0, saturday).suggestions.some(prompt => /^I missed/.test(prompt)));

  fakeElements['ask-panel'] = makeFakeElement('ask-panel');
  vm.runInContext('initCopilot(); activeCommuteId = null; activeLegIndex = 0; legBoarded = [];', sandbox);
  sandbox.__switchTab('ask');
  check('Ask without a selection offers setup guidance', !fakeElements['ask-setup'].hidden &&
    fakeElements['ask-context'].textContent.includes('Commutes'));
  fakeElements['ask-setup'].click();
  check('The setup action opens the Commutes tab', sandbox.__getActiveTab() === 'commutes');

  sandbox.__setCommutes([fictionalCommute]);
  sandbox.__fixtureNow = now;
  vm.runInContext(`
    activeCommuteId = 'cmt_fictional_shell_test';
    Date = class extends Date {
      constructor(...args) { super(...(args.length ? args : [__fixtureNow.getTime()])); }
    };
  `, sandbox);
  sandbox.__switchTab('ask');
  check('Ask renders the selected commute context in the dedicated view',
    fakeElements['ask-context'].textContent === context.text && fakeElements['ask-setup'].hidden);
  const input = fakeElements['copilot-input'];
  const form = fakeElements['ask-form'];
  const messages = fakeElements['copilot-messages'];
  input.value = 'What is my next commute?';
  let prevented = false;
  form._listeners.submit[0]({ preventDefault() { prevented = true; } });
  check('Form submission runs the deterministic answer with the same departure',
    prevented && input.value === '' && messages.children.length === 2 &&
    messages.children[1].textContent.includes(clock(expectedDeparture)));
  const messagesBefore = [...messages.children];
  const suggestionsBefore = fakeElements['copilot-suggestions'].textContent;
  sandbox.__switchTab('today');
  sandbox.__switchTab('commutes');
  sandbox.__switchTab('ask');
  check('Ask retains the same message nodes and follow-up suggestions across tab switches',
    messages.children.length === 2 && messages.children.every((child, i) => child === messagesBefore[i]) &&
    fakeElements['copilot-suggestions'].textContent === suggestionsBefore);
}

console.log('Demo Day welcome and inline Ask');
{
  const sunday = new Date(2026, 11, 6, 23, 50);
  sandbox.__fixtureNow = sunday;
  sandbox.setInterval = () => 0;
  sandbox.clearInterval = () => {};
  sandbox.__setCommutes([]);
  vm.runInContext("activeCommuteId = null; addDemoRoundTripSchedule(); renderAll(); switchTab('today');", sandbox);
  check('Today offers the demo before setup', /Try a demo commute.*Create my commute/s.test(fakeElements.dashboard.innerHTML));
  check('Ask is hidden until a commute is active', fakeElements['ask-panel'].hidden);
  const storageKey = vm.runInContext('COMMUTES_KEY', sandbox);
  sandbox.localStorage.setItem(storageKey, JSON.stringify([fictionalCommute]));
  const recordsBeforeDemo = sandbox.localStorage.getItem(storageKey);
  fakeElements.welcomeSampleBtn.click();
  const outbound = vm.runInContext('activeCommute()', sandbox);
  check('Demo opens directly in Today and can resume without changing saved records',
    sandbox.__getActiveTab() === 'today' && outbound.demo &&
    vm.runInContext("initialCommuteId(new Date(), readStartupChoice()) === 'demo_day_outbound' && commutes.length === 0", sandbox) &&
    sandbox.localStorage.getItem(storageKey) === recordsBeforeDemo);
  check('Today hosts the existing Ask panel', fakeElements['ask-panel'].parentNode === fakeElements['today-ask'] && !fakeElements['ask-panel'].hidden);

  messagesForDemo().textContent = '';
  const prompts = ['I missed my train', 'Can I make my connection?', 'When will I arrive?', "What's my next option?"];
  const chip = makeFakeElement('demo-question');
  chip.classList.add('copilot-suggestion');
  for (const prompt of prompts) {
    chip.textContent = prompt;
    const transcript = messagesForDemo();
    const previousLength = transcript.children.length;
    fakeElements['today-quick-questions']._listeners.click[0]({ target: chip });
    check('Sunday demo produces a DEMO result for ' + prompt,
      transcript.children.length === previousLength + 2 &&
      /DEMO|simulated/.test(transcript.children.at(-1).innerHTML + transcript.children.at(-1).textContent +
        transcript.children.at(-1).children.map(child => child.innerHTML).join(' ')));
  }
  const lastMessage = messagesForDemo().children.at(-1);
  sandbox.__switchTab('ask');
  check('Full Ask displays the identical conversation', fakeElements['ask-panel'].parentNode === fakeElements['view-ask'] &&
    messagesForDemo().children.at(-1) === lastMessage);
  sandbox.__switchTab('today');
  fakeElements.demoDirectionBtn.click();
  check('Return is the linked reverse demo route, still with a calculable arrival',
    vm.runInContext(`activeCommute().id === 'demo_day_return' &&
      calculateJourneyMetrics(activeCommute(), 0, new Date()).finalArr instanceof Date`, sandbox));
  sandbox.__setCommutes([fictionalCommute]);
  vm.runInContext('startDemoCommute()', sandbox);
  check('Trying the demo with a saved commute leaves the record intact',
    sandbox.localStorage.getItem(storageKey) === recordsBeforeDemo &&
    vm.runInContext("commutes[0].id === 'cmt_fictional_shell_test'", sandbox));
  vm.runInContext("activateCommute('cmt_fictional_shell_test')", sandbox);
  check('An explicit saved commute selection takes precedence on return',
    vm.runInContext("initialCommuteId(new Date(), readStartupChoice()) === 'cmt_fictional_shell_test'", sandbox));

  function messagesForDemo() { return fakeElements['copilot-messages']; }
}

async function testFreshStartup() {
  console.log('Fresh startup with and without a generated timetable');
  const store = new Map();
  sandbox.setTimeout = () => 0;
  sandbox.localStorage = {
    getItem: key => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: key => store.delete(key)
  };
  const scheduled = require('./fixtures/scheduled_corridor.synthetic.json');
  const scheduledSample = {
    ...scheduled.sampleCommutes[0],
    id: 'generated_timetable_example'
  };
  delete scheduledSample.demo;
  let withLocalSchedule = true;
  sandbox.fetch = async url => {
    const pathname = url.split('?')[0];
    const doc = pathname === 'data/mock_schedule.json' ? mockSchedule :
      pathname === 'data/demo_schedule.json' ? demoSchedule :
      pathname === 'data/hblr_schedule.json' && withLocalSchedule
        ? { ...scheduled, sampleCommutes: [scheduledSample] } : null;
    return { ok: Boolean(doc), json: async () => structuredClone(doc) };
  };
  const boot = () => vm.runInContext('init()', sandbox);
  const storageKey = vm.runInContext('COMMUTES_KEY', sandbox);

  check('Profile starts with no browser storage', store.size === 0);
  await boot();
  check('Timetable is loaded, but its example is never added to a fresh profile',
    vm.runInContext("ScheduleService.services.some(s => s.dataBasis === 'scheduled') && activeCommute() === null && commutes.every(isDemoCommute)", sandbox) &&
    !store.get(storageKey).includes(scheduledSample.id));
  check('Fresh local preview shows the demo before setup', /Try a demo commute.*Create my commute/s.test(fakeElements.dashboard.innerHTML));
  check('Welcome omits the separate MTA demo link', !fakeElements.dashboard.innerHTML.includes('#explore-mta'));

  fakeElements.welcomeCreateBtn.click();
  check('Create opens the existing round-trip setup with no active journey',
    fakeElements.sheet.classList.contains('open') && sandbox.__getActiveTab() === 'commutes' &&
    vm.runInContext("tripDraft.name === '' && activeCommute() === null", sandbox));
  await boot();
  check('Reload returns to setup after choosing Create', fakeElements.sheet.classList.contains('open') &&
    vm.runInContext("readStartupChoice() === 'create' && activeCommute() === null", sandbox));
  vm.runInContext("closeRoundTripSetup(); switchTab('today')", sandbox);
  const beforeDemo = store.get(storageKey);
  fakeElements.welcomeSampleBtn.click();
  check('Demo opens Today with a synthetic journey even with the local timetable available',
    sandbox.__getActiveTab() === 'today' && vm.runInContext('activeCommute().demo', sandbox) &&
    store.get(storageKey) === beforeDemo);
  vm.runInContext('startDemoCommute(1)', sandbox);
  await boot();
  check('Reload restores the selected demo direction', vm.runInContext("activeCommute().id === 'demo_day_return'", sandbox));

  store.clear();
  withLocalSchedule = false;
  await boot();
  check('A fresh public profile also shows onboarding with nothing selected',
    vm.runInContext('activeCommute() === null', sandbox) && fakeElements.dashboard.innerHTML.includes('Try a demo commute'));

  store.clear();
  withLocalSchedule = true;
  store.set(storageKey, JSON.stringify([scheduledSample, fictionalCommute]));
  await boot();
  check('An existing scheduled journey and saved commute both survive startup',
    vm.runInContext("commutes.some(c => c.id === 'generated_timetable_example') && commutes.some(c => c.id === 'cmt_fictional_shell_test')", sandbox));
  vm.runInContext("activateCommute('cmt_fictional_shell_test')", sandbox);
  await boot();
  check('Reload restores the previous explicitly selected saved commute',
    vm.runInContext("activeCommute().id === 'cmt_fictional_shell_test'", sandbox));
}

testFreshStartup().then(() => {
  console.log('\n============================================================');
  console.log(`Total: ${testsPassed + testsFailed} tests | ${testsPassed} passed | ${testsFailed} failed`);
  console.log('============================================================\n');
  process.exitCode = testsFailed ? 1 : 0;
}).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
