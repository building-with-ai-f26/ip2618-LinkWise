import assert from 'node:assert/strict';
import { constants, runInNewContext } from 'node:vm';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { allowedQuestion, classifyLocally, modelClassificationIssue, shape, validClassification } from '../docs/app/ask_ai.mjs';
import * as workerModule from '../tools/ask-ai/worker.mjs';
import { evaluationTimeoutMs, interactiveTimeoutMs, routes } from '../tools/ask-ai/config.mjs';

const { AskBudget, interpret } = workerModule;
assert.deepEqual(Object.keys(workerModule).sort(), ['AskBudget', 'default', 'interpret']);
assert.deepEqual(Object.keys(workerModule.default), ['fetch']);
assert.equal(typeof workerModule.default.fetch, 'function');
import { cases } from '../tools/ask-ai/cases.mjs';
import { evaluate } from '../tools/ask-ai/evaluate.mjs';

const origin = 'http://127.0.0.1:8000';
const endpoint = 'http://127.0.0.1:8787/classify';
const request = (body, requestOrigin = origin, url = endpoint) => new Request(url, {
  method: 'POST', headers: { Origin: requestOrigin, 'Content-Type': 'application/json' }, body
});
const completion = content => Response.json({ choices: [{ finish_reason: 'stop', message: { content } }] });
const env = {
  ASK_AI_ENABLED: '1', ASK_MODEL: 'deepseek', OPENROUTER_API_KEY: 'mock-only',
  ASK_BUDGET: { idFromName: name => name, get: () => ({ fetch: async () => new Response(null, { status: 204 }) }) }
};

let upstreamCalls = 0;
for (const item of cases) {
  assert.ok(allowedQuestion(item.text), `fixture ${item.id} admitted`);
  assert.ok(validClassification(item.expected));
  const response = await interpret(request(JSON.stringify({ text: item.text, priorIntent: item.priorIntent })), env,
    async (url, options) => {
      upstreamCalls++;
      assert.equal(url, 'https://openrouter.ai/api/v1/chat/completions');
      assert.equal(options.method, 'POST');
      assert.equal(options.headers.get('Authorization'), 'Bearer mock-only');
      assert.equal(options.headers.get('Content-Type'), 'application/json');
      assert.equal(options.redirect, 'manual');
      assert.equal(options.signal.aborted, false);
      const body = JSON.parse(options.body);
      assert.equal(body.model, 'deepseek/deepseek-v4.1-flash-1017');
      assert.deepEqual(body.provider.only, ['river']);
      assert.equal(body.provider.allow_fallbacks, false);
      assert.equal(body.provider.zdr, true);
      assert.equal(body.provider.data_collection, 'deny');
      assert.equal(body.provider.require_parameters, true);
      assert.deepEqual(body.provider.max_price, { prompt: 0.12, completion: 0.48 });
      assert.deepEqual(body.provider.order, ['river']);
      assert.equal(body.max_tokens, 1024);
      assert.deepEqual(body.reasoning, { enabled: false });
      assert.equal(body.response_format.json_schema.strict, true);
      assert.deepEqual(JSON.parse(body.messages[1].content), { text: item.text, priorIntent: item.priorIntent });
      return completion(JSON.stringify({ classification: item.expected }));
    });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('X-Ask-Route'), 'deepseek');
  assert.deepEqual(await response.json(), item.expected);
}
assert.equal(upstreamCalls, cases.length);

const question = JSON.stringify({ text: cases[0].text, priorIntent: null });
const unsupported = { intent: 'unknown', leg: 'unspecified', clarification: 'unsupported' };
for (const text of ['buy me a train ticket', 'refund my rail ticket', 'write a story about a train', 'what is the weather like']) {
  const input = { text, priorIntent: 'missed_train' };
  const response = await interpret(request(JSON.stringify(input)), env, async (_, options) => {
    const body = JSON.parse(options.body);
    const prompt = body.messages[0].content;
    assert.match(prompt, /Check scope first/);
    assert.match(prompt, /buy, book, pay for, or refund travel/);
    assert.match(prompt, /intent unknown, leg unspecified, clarification unsupported/);
    assert.match(prompt, /even if the question mentions a train or priorIntent is supported/);
    assert.match(prompt, /Use which_leg only when a missed-train question/);
    assert.deepEqual(JSON.parse(body.messages[1].content), input);
    return completion(JSON.stringify({ classification: unsupported }));
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), unsupported);
}
const noUpstream = async () => { upstreamCalls++; throw new Error('should stay local'); };
assert.equal((await interpret(request(question, 'https://example.test'), env, noUpstream)).status, 403);
assert.equal((await interpret(request(question, origin, 'https://example.test/classify'), env, noUpstream)).status, 403);
assert.equal((await interpret(request(question), { ...env, ASK_AI_ENABLED: '0' }, noUpstream)).status, 503);
assert.equal((await interpret(request(question), { ...env, ASK_MODEL: 'unknown' }, noUpstream)).status, 503);
assert.equal((await interpret(request('not json'), env, noUpstream)).status, 400);
assert.equal((await interpret(request(' '.repeat(513)), env, noUpstream)).status, 400);
assert.equal((await interpret(request(JSON.stringify({ text: 'track 506', priorIntent: null })), env, noUpstream)).status, 400);
assert.equal((await interpret(request(question), { ...env, ASK_BUDGET: null }, noUpstream)).status, 503);
assert.equal((await interpret(request(question), {
  ...env, ASK_BUDGET: { ...env.ASK_BUDGET, get: () => ({ fetch: async () => new Response(null, { status: 429 }) }) }
}, noUpstream)).status, 429);
assert.equal(upstreamCalls, cases.length);
const deepSeekCap = routes.deepseek.maxOutput;
try {
  routes.deepseek.maxOutput = 2048;
  const overBudget = await interpret(request(question), env, noUpstream);
  assert.equal(overBudget.status, 503);
  assert.equal(upstreamCalls, cases.length);
} finally {
  routes.deepseek.maxOutput = deepSeekCap;
}
for (const badOutput of [
  'not-json',
  JSON.stringify({ classification: { intent: 'book_ticket', leg: 'unspecified', clarification: 'none' } }),
  JSON.stringify({ classification: { ...cases[0].expected, departure: '08:00' } }),
  JSON.stringify({ classification: { intent: 'arrival_time', leg: 'second', clarification: 'none' } })
]) {
  assert.equal((await interpret(request(question), env, async () => completion(badOutput))).status, 502);
}
assert.equal((await interpret(request(question), env, async () => new Response(null, { status: 404 }))).status, 503);
assert.equal((await interpret(request(question), env, async () => new Response(null, { status: 429 }))).status, 429);
assert.equal((await interpret(request(question), env, async () => { throw new DOMException('timed out', 'TimeoutError'); })).status, 504);
assert.equal((await interpret(request(question), { ...env, ASK_MODEL: 'nano' }, async (_, options) => {
  const body = JSON.parse(options.body);
  assert.equal(body.model, 'openai/gpt-5-nano-2025-08-07');
  assert.deepEqual(body.provider.only, ['openai']);
  assert.equal(body.max_tokens, 256);
  return completion(JSON.stringify({ classification: cases[0].expected }));
})).status, 200);
assert.equal((await interpret(request(question), { ...env, ASK_MODEL: 'gemini' }, async (_, options) => {
  const body = JSON.parse(options.body);
  assert.equal(body.model, 'google/gemini-3.1-flash-lite');
  assert.deepEqual(body.provider.only, ['google-vertex/global']);
  assert.equal(body.max_tokens, 256);
  return completion(JSON.stringify({ classification: cases[0].expected }));
})).status, 200);

const diagnostics = { ...env, ASK_AI_DIAGNOSTIC: '1' };
for (const [upstream, status, upstreamStatus, code] of [
  [async () => new Response('fixture raw upstream detail', { status: 502 }), 503, '502', 'upstream_http_error'],
  [async () => Response.json({ error: { message: 'fixture raw upstream detail' } }), 502, '200', 'upstream_error_envelope'],
  [async () => completion('not json'), 502, '200', 'invalid_json'],
  [async () => completion('{}'), 502, '200', 'schema_mismatch'],
  [async () => { throw new TypeError('fixture raw transport detail'); }, 502, 'none', 'upstream_transport']
]) {
  const response = await interpret(request(question), diagnostics, upstream);
  assert.equal(response.status, status);
  assert.equal(response.headers.get('X-Ask-Upstream-Status'), upstreamStatus);
  assert.equal(response.headers.get('X-Ask-Diagnostic-Code'), code);
  assert.doesNotMatch(await response.text(), /fixture raw/);
}
assert.equal((await interpret(request(question), env, async () => completion('{}')))
  .headers.get('X-Ask-Diagnostic-Code'), null);

const valid = cases[0].expected;
for (const [payload, issue] of [
  [null, 'invalid_object'],
  [{}, 'missing_fields'],
  [{ classification: valid, notes: 'fixture' }, 'extra_fields'],
  [{ classification: { intent: 'missed_train', notes: 'fixture' } }, 'missing_and_extra_fields'],
  [{ classification: { ...valid, intent: 'book_ticket' } }, 'invalid_enum'],
  [{ classification: { ...valid, leg: null } }, 'invalid_enum'],
  [{ classification: { ...valid, intent: 'arrival_time', leg: 'second' } }, 'invalid_combination'],
  [{ classification: { ...valid, intent: 'unknown', clarification: 'none' } }, 'invalid_combination'],
  [{ classification: { ...valid, intent: 'platform_info', clarification: 'which_leg' } }, 'invalid_combination']
]) {
  const response = await interpret(request(question), diagnostics, async () => completion(JSON.stringify(payload)));
  assert.equal(response.headers.get('X-Ask-Schema-Issue'), issue);
  assert.deepEqual(await response.json(), { error: 'classification' });
}
for (const item of cases) assert.equal(modelClassificationIssue({ classification: item.expected }), null);
const branches = shape.properties.classification.anyOf;
const fieldValues = key => [...new Set(branches.flatMap(branch => branch.properties[key].enum))];
for (const intent of fieldValues('intent')) {
  for (const leg of fieldValues('leg')) {
    for (const clarification of fieldValues('clarification')) {
      const value = { intent, leg, clarification };
      const schemaAllows = branches.some(branch => branch.required.every(key => branch.properties[key].enum.includes(value[key])));
      assert.equal(validClassification(value), schemaAllows);
    }
  }
}

let truncatedCalls = 0;
const truncated = await interpret(request(question), diagnostics, async () => {
  truncatedCalls++;
  return Response.json({
    choices: [{ finish_reason: 'length', message: { content: '{"intent":', reasoning: 'fixture private reasoning' } }],
    usage: { prompt_tokens: 203, completion_tokens: 1024, completion_tokens_details: { reasoning_tokens: 960 } }
  });
});
assert.equal(truncatedCalls, 1);
assert.equal(truncated.status, 502);
assert.equal(truncated.headers.get('X-Ask-Diagnostic-Code'), 'output_truncated');
assert.equal(truncated.headers.get('X-Ask-Finish-Reason'), 'length');
assert.equal(truncated.headers.get('X-Ask-Prompt-Tokens'), '203');
assert.equal(truncated.headers.get('X-Ask-Completion-Tokens'), '1024');
assert.equal(truncated.headers.get('X-Ask-Reasoning-Tokens'), '960');
assert.deepEqual(await truncated.json(), { error: 'classification' });

const completeReply = () => Response.json({
  choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ classification: cases[0].expected }), reasoning: 'fixture private reasoning' } }],
  usage: { prompt_tokens: 203, completion_tokens: 31, completion_tokens_details: { reasoning_tokens: 0 } }
});
const complete = await interpret(request(question), diagnostics, async () => completeReply());
assert.equal(complete.status, 200);
assert.equal(complete.headers.get('X-Ask-Finish-Reason'), 'stop');
assert.equal(complete.headers.get('X-Ask-Reasoning-Tokens'), '0');
assert.deepEqual(await complete.json(), cases[0].expected);
const diagnosticsOff = await interpret(request(question), env, async () => completeReply());
assert.equal(diagnosticsOff.headers.get('X-Ask-Finish-Reason'), null);
assert.equal(diagnosticsOff.headers.get('X-Ask-Completion-Tokens'), null);
const selectedIds = [9, 12, 16, 22, 23];
const sentTexts = [];
const targeted = await evaluate('deepseek', selectedIds, async (_, options) => {
  const { text } = JSON.parse(options.body);
  sentTexts.push(text);
  const fixture = cases.find(item => item.text === text);
  return Response.json(fixture.expected, { headers: { 'X-Ask-Route': 'deepseek' } });
}, async () => {});
assert.deepEqual(targeted.map(row => row.id), selectedIds);
assert.deepEqual(sentTexts, selectedIds.map(id => cases[id - 1].text));
assert.ok(targeted.every(row => row.exact && row.predicted.intent === row.expected.intent));
assert.ok(targeted.every(row => !Object.hasOwn(row, 'text')));
const invalidMetadata = await interpret(request(question), diagnostics, async () => Response.json({
  choices: [{ finish_reason: 'fixture private status', message: { content: '' } }],
  usage: { prompt_tokens: 'fixture private text', completion_tokens: -1 }
}));
assert.equal(invalidMetadata.headers.get('X-Ask-Finish-Reason'), 'other');
assert.equal(invalidMetadata.headers.get('X-Ask-Prompt-Tokens'), null);
assert.equal(invalidMetadata.headers.get('X-Ask-Completion-Tokens'), null);

const reported = await evaluate('deepseek', 3, (() => {
  const responses = [
    new Response(null, { status: 502, headers: truncated.headers }),
    Response.json(cases[0].expected, { headers: complete.headers }),
    new Response(null, { status: 502, headers: invalidMetadata.headers })
  ];
  return async () => responses.shift();
})(), async () => {});
assert.deepEqual(reported.map(item => [
  item.finishReason, item.promptTokens, item.completionTokens, item.reasoningTokens, item.reachedOutputCap
]), [
  ['length', 203, 1024, 960, true],
  ['stop', 203, 31, 0, false],
  ['other', null, null, null, null]
]);


for (const status of [301, 302, 303, 307, 308]) {
  for (const location of [null, 'https://openrouter.ai/another-path', 'https://example.test/redirect']) {
    const calls = [];
    let upstreamReads = 0;
    const response = await interpret(request(question), diagnostics, async (url, options) => {
      calls.push({ url, redirect: options.redirect, authorization: options.headers.get('Authorization') });
      const redirect = new Response('fixture redirect body', { status, headers: location ? { Location: location } : {} });
      Object.defineProperties(redirect, {
        body: { get() { upstreamReads++; throw new Error('redirect body was accessed'); } },
        headers: { get() { upstreamReads++; throw new Error('redirect headers were accessed'); } },
        json: { value: () => { upstreamReads++; throw new Error('redirect JSON was read'); } },
        text: { value: () => { upstreamReads++; throw new Error('redirect text was read'); } }
      });
      return redirect;
    });
    assert.deepEqual(calls, [{
      url: 'https://openrouter.ai/api/v1/chat/completions', redirect: 'manual', authorization: 'Bearer mock-only'
    }]);
    assert.equal(upstreamReads, 0);
    assert.equal(response.status, 502);
    assert.equal(response.headers.get('X-Ask-Upstream-Status'), String(status));
    assert.equal(response.headers.get('X-Ask-Diagnostic-Code'), 'upstream_redirect');
    assert.equal(response.headers.get('Location'), null);
    assert.deepEqual(await response.json(), { error: 'unavailable' });
  }
}
for (const [message, expected] of [
  ['redirect mode is set to error', 'redirect'],
  ['TLS certificate fixture', 'tls'],
  ['getaddrinfo ENOTFOUND fixture', 'dns'],
  ['socket ECONNRESET fixture', 'connection']
]) {
  const response = await interpret(request(question), diagnostics, async () => { throw new TypeError(message); });
  assert.equal(response.headers.get('X-Ask-Transport-Category'), expected);
  assert.doesNotMatch(await response.text(), /fixture|redirect mode/);
}
const setupFailure = await interpret(request(question), { ...diagnostics, OPENROUTER_API_KEY: 'mock\ninvalid' }, noUpstream);
assert.equal(setupFailure.headers.get('X-Ask-Diagnostic-Code'), 'upstream_request_setup');
assert.equal(setupFailure.headers.get('X-Ask-Upstream-Status'), 'none');
assert.equal(upstreamCalls, cases.length);

let row;
const ctx = { storage: { sql: { exec(query, day, daily, total) {
  if (query.startsWith('SELECT')) return { toArray: () => row ? [row] : [] };
  if (query.startsWith('INSERT')) row = { day, daily, total };
} } } };
const budget = new AskBudget(ctx);
const statuses = await Promise.all(Array.from({ length: 61 }, async () => (await budget.fetch()).status));
assert.equal(statuses.filter(status => status === 204).length, 60);
assert.equal((await new AskBudget(ctx).fetch()).status, 429);
row = { day: '1999-01-01', daily: 60, total: 199 };
assert.equal((await new AskBudget(ctx).fetch()).status, 204);
row.day = '1999-01-01';
assert.equal((await new AskBudget(ctx).fetch()).status, 429);

// Evaluation and interactive requests use the same persisted quota.
const evaluationEnv = {
  ...env, ASK_AI_EVALUATION: '1',
  ASK_BUDGET: { idFromName: name => name, get: () => budget }
};
const today = new Date().toISOString().slice(0, 10);
row = { day: today, daily: 58, total: 58 };
const delays = [];
const timeouts = [];
let evaluationUpstreamCalls = 0;
const realTimeout = AbortSignal.timeout;
try {
  AbortSignal.timeout = milliseconds => {
    timeouts.push(milliseconds);
    return realTimeout(milliseconds);
  };
  const evaluated = await evaluate('deepseek', 5,
    (url, options) => interpret(new Request(url, options), evaluationEnv, async () => {
      evaluationUpstreamCalls++;
      if (evaluationUpstreamCalls === 1) throw new DOMException('mock timeout', 'TimeoutError');
      return completeReply();
    }),
    async milliseconds => { delays.push(milliseconds); });
  assert.deepEqual(evaluated.map(item => [item.status, item.diagnosticCode, item.reservationConfirmed]), [
    [504, 'upstream_timeout', true], [200, 'ok', true], [429, 'local_daily_quota', false]
  ]);
  assert.deepEqual(delays, [1000, 1000]);
  assert.equal(evaluationUpstreamCalls, 2);
  assert.equal(timeouts.filter(ms => ms === evaluationTimeoutMs).length, 2);
  assert.equal(timeouts.filter(ms => ms === evaluationTimeoutMs + 2000).length, 3);
  assert.equal(row.total, 60);

  row = { day: today, daily: 0, total: 199 };
  const limited = await interpret(request(question), { ...evaluationEnv, ASK_AI_DIAGNOSTIC: '1' },
    async () => new Response(null, { status: 429 }));
  assert.equal(limited.headers.get('X-Ask-Diagnostic-Code'), 'upstream_rate_limit');
  assert.equal(limited.headers.get('X-Ask-Upstream-Status'), '429');
  assert.equal(row.total, 200);
  assert.ok(timeouts.includes(interactiveTimeoutMs));
  const exhausted = await interpret(request(question), { ...evaluationEnv, ASK_AI_DIAGNOSTIC: '1' }, noUpstream);
  assert.equal(exhausted.headers.get('X-Ask-Diagnostic-Code'), 'local_lifetime_quota');
  assert.equal(exhausted.headers.get('X-Ask-Reservation'), null);
  const disabled = await evaluate('deepseek', 3, (url, options) => interpret(new Request(url, options), env, noUpstream));
  assert.deepEqual(disabled.map(item => item.status), [403]);
  assert.equal(upstreamCalls, cases.length);
} finally {
  AbortSignal.timeout = realTimeout;
}

assert.equal(await classifyLocally('next train from 74 main street', null, [], noUpstream), null);
assert.equal(await classifyLocally('train left without me', null, [{ name: 'Train' }], noUpstream), null);
assert.equal(upstreamCalls, cases.length);
assert.equal(await classifyLocally(cases[0].text, null, [], async () => new Response(null, { status: 504 })), null);
assert.deepEqual(await classifyLocally(cases[0].text, 'arrival_time', [{ id: 'fixture-id', legs: [] }], async (url, options) => {
  assert.equal(url, endpoint);
  assert.deepEqual(JSON.parse(options.body), { text: cases[0].text, priorIntent: 'arrival_time' });
  return Response.json(cases[0].expected);
}), cases[0].expected);

const preflight = await interpret(new Request(endpoint, {
  method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type' }
}), env, noUpstream);
assert.equal(preflight.status, 204);
assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), origin);
assert.equal(preflight.headers.get('Access-Control-Allow-Headers'), 'Content-Type');

const appUrl = new URL('../docs/app/app.js', import.meta.url);
const source = readFileSync(appUrl, 'utf8').replace(/\ninit\(\)\.catch\(showFatalError\);\s*$/, '');
function browserHarness(location) {
  const nodes = new Map();
  const answers = [];
  const messages = [];
  const context = {
    document: { getElementById(id) {
      if (!nodes.has(id)) nodes.set(id, { handlers: {}, value: '', addEventListener(type, cb) { this.handlers[type] = cb; } });
      return nodes.get(id);
    } },
    window: { location },
    parseIntent: text => ({ intent: text === 'What time will I arrive?' ? 'arrival_time' : 'unknown', rawText: text }),
    generateResponse: parsed => { answers.push(parsed); return { text: 'local answer' }; },
    messages
  };
  runInNewContext(source + '\naddMessage = (...args) => messages.push(args); updateSuggestions = () => {}; initCopilot();', context, {
    filename: fileURLToPath(appUrl), importModuleDynamically: constants.USE_MAIN_CONTEXT_DEFAULT_LOADER
  });
  return {
    node: id => nodes.get(id), answers, messages,
    async send(text) {
      nodes.get('copilot-input').value = text;
      await nodes.get('ask-form').handlers.submit({ preventDefault() {} });
    }
  };
}

const captured = [];
const actualFetch = globalThis.fetch;
try {
  let workerAvailable = true;
  globalThis.fetch = async (url, options) => {
    captured.push({ url, body: JSON.parse(options.body), credentials: options.credentials });
    if (!workerAvailable) return new Response(null, { status: 504 });
    const headers = new Headers(options.headers);
    headers.set('Origin', origin);
    return interpret(new Request(url, { ...options, headers }), env,
      async () => completion(JSON.stringify({ classification: cases[0].expected })));
  };

  const browser = browserHarness({ origin, search: '' });
  const toggle = browser.node('ask-ai-toggle');
  assert.equal(browser.node('ask-ai-options').hidden, false);
  assert.equal(toggle.checked, false);
  await browser.send(cases[0].text);
  assert.equal(browser.answers.at(-1).intent, 'unknown');
  assert.equal(captured.length, 0);

  toggle.checked = true;
  toggle.handlers.change();
  await browser.send('What time will I arrive?');
  assert.equal(browser.answers.at(-1).intent, 'arrival_time');
  assert.equal(captured.length, 0);
  await browser.send(cases[0].text);
  assert.deepEqual(captured, [{ url: endpoint, body: { text: cases[0].text, priorIntent: 'arrival_time' }, credentials: 'omit' }]);
  assert.equal(browser.answers.at(-1).intent, 'missed_train');
  assert.equal(browser.messages.at(-1)[3], true);

  await browser.send('next train from 74 main street');
  assert.equal(captured.length, 1);
  workerAvailable = false;
  await browser.send(cases[0].text);
  assert.equal(captured.length, 2);
  assert.equal(browser.answers.at(-1).intent, 'unknown');
  assert.equal(browser.messages.at(-1)[3], false);

  toggle.checked = false;
  toggle.handlers.change();
  await browser.send(cases[0].text);
  assert.equal(captured.length, 2);
  const publicBrowser = browserHarness({ origin: 'https://example.test', search: '?private-ask=1' });
  assert.equal(publicBrowser.node('ask-ai-options').hidden, true);
  publicBrowser.node('ask-ai-toggle').checked = true;
  await publicBrowser.send(cases[0].text);
  assert.equal(publicBrowser.answers.at(-1).intent, 'unknown');
  assert.equal(captured.length, 2);
} finally {
  globalThis.fetch = actualFetch;
}
console.log(`PASS: ${cases.length} synthetic cases, mock browser-to-Worker flow, privacy, quotas and failure handling`);
