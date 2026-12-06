// Run only against the loopback Worker configured with the named model.
import { createRequire } from 'node:module';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { allowedQuestion, validClassification } from '../../docs/app/ask_ai.mjs';
import { cases } from './cases.mjs';
import { evaluationTimeoutMs, routes } from './config.mjs';

const { parseIntent } = createRequire(import.meta.url)('../../docs/app/connection_copilot.js');

function readTokenCount(headers, name) {
  const raw = headers.get(name);
  if (raw === null || !/^\d+$/.test(raw)) return null;
  const count = Number(raw);
  return Number.isSafeInteger(count) ? count : null;
}

export async function evaluate(model, selection, request = fetch, pause = delay) {
  const fixtures = Array.isArray(selection) ? selection.map(id => cases.find(item => item.id === id)) : cases.slice(0, selection);
  const rows = [];
  for (const item of fixtures) {
    if (!allowedQuestion(item.text)) throw new Error(`Fixture ${item.id} is outside the allowed vocabulary`);
    if (rows.length) await pause(1000);
    const baseline = parseIntent(item.text).intent;
    const start = performance.now();
    let status = 'network';
    let result;
    let observedRoute;
    let diagnosticCode;
    let upstreamStatus;
    let schemaIssue;
    let finishReason;
    let promptTokens = null;
    let completionTokens = null;
    let reasoningTokens = null;
    let reservationConfirmed = false;
    try {
      const response = await request('http://127.0.0.1:8787/classify', {
        method: 'POST',
        headers: { Origin: 'http://127.0.0.1:8000', 'Content-Type': 'application/json', 'X-Ask-Mode': 'evaluation' },
        body: JSON.stringify({ text: item.text, priorIntent: item.priorIntent }),
        redirect: 'error',
        signal: AbortSignal.timeout(evaluationTimeoutMs + 2000)
      });
      status = response.status;
      observedRoute = response.headers.get('X-Ask-Route');
      diagnosticCode = response.headers.get('X-Ask-Diagnostic-Code');
      upstreamStatus = response.headers.get('X-Ask-Upstream-Status');
      const issue = response.headers.get('X-Ask-Schema-Issue');
      schemaIssue = ['invalid_object', 'missing_fields', 'extra_fields', 'missing_and_extra_fields', 'invalid_enum', 'invalid_combination'].includes(issue)
        ? issue : null;
      const reason = response.headers.get('X-Ask-Finish-Reason');
      finishReason = ['stop', 'length', 'content_filter', 'tool_calls', 'error', 'other'].includes(reason) ? reason : null;
      promptTokens = readTokenCount(response.headers, 'X-Ask-Prompt-Tokens');
      completionTokens = readTokenCount(response.headers, 'X-Ask-Completion-Tokens');
      reasoningTokens = readTokenCount(response.headers, 'X-Ask-Reasoning-Tokens');
      reservationConfirmed = response.headers.get('X-Ask-Reservation') === 'accepted';
      if (response.ok) result = await response.json();
    } catch {}
    if (status === 200 && observedRoute !== model) throw new Error('Worker is configured for a different model');
    const schemaValid = validClassification(result);
    const exact = schemaValid && Object.entries(item.expected).every(([key, value]) => result[key] === value);
    rows.push({ id: item.id, status, upstreamStatus, diagnosticCode, schemaIssue, reservationConfirmed,
      finishReason, promptTokens, completionTokens, reasoningTokens,
      reachedOutputCap: completionTokens === null ? null : completionTokens >= routes[model].maxOutput,
      expected: item.expected, predicted: schemaValid ? result : null,
      schemaValid, exact, classifierIntentCorrect: schemaValid && result.intent === item.expected.intent,
      baselineCorrect: baseline === item.expected.intent, eligible: baseline === 'unknown',
      recoveredIntent: baseline === 'unknown' && item.expected.intent !== 'unknown' && exact,
      latencyMs: Math.round(performance.now() - start) });
    // Stop on either quota source. Do not retry failed or timed-out attempts.
    if ([403, 429, 503, 'network'].includes(status)) break;
  }
  return rows;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const [model, flag, count, ...extra] = process.argv.slice(2);
  const limit = flag === undefined ? cases.length : Number(count);
  const ids = /^\d+(,\d+){0,4}$/.test(count ?? '') ? count.split(',').map(Number) : [];
  const selected = flag === '--cases' ? ids : limit;
  const validSelection = flag === '--cases'
    ? ids.length > 0 && new Set(ids).size === ids.length && ids.every(id => cases.some(item => item.id === id))
    : (flag === undefined || flag === '--limit') && Number.isInteger(limit) && limit >= 1 && limit <= cases.length;
  if (!Object.hasOwn(routes, model ?? '') || extra.length || !validSelection) {
    throw new Error('Usage: node tools/ask-ai/evaluate.mjs deepseek|nano|gemini [--limit 1..26 | --cases ID[,ID] (up to five)]');
  }
  const rows = await evaluate(model, selected);
  const validLatencies = rows.filter(row => row.schemaValid).map(row => row.latencyMs).sort((a, b) => a - b);
  const percentile = p => validLatencies.length ? validLatencies[Math.ceil(p * validLatencies.length) - 1] : null;
  console.log(JSON.stringify({
    configuredRouteLabel: routes[model], requested: Array.isArray(selected) ? selected.length : selected, attempts: rows.length,
    confirmedReservations: rows.filter(row => row.reservationConfirmed).length,
    schemaValid: validLatencies.length,
    baselineIntentCorrect: rows.filter(row => row.baselineCorrect).length,
    classifierIntentCorrect: rows.filter(row => row.classifierIntentCorrect).length,
    exactClassification: rows.filter(row => row.exact).length,
    aiEligibleCases: rows.filter(row => row.eligible).length,
    recoveredIntents: rows.filter(row => row.recoveredIntent).length,
    latencyOnValidResponsesMs: { p50: percentile(0.5), p95: percentile(0.95) }, rows
  }, null, 2));
  if (!validLatencies.length) process.exitCode = 1;
}
