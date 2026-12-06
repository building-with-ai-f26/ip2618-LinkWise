import { allowedQuestion, intents, modelClassificationIssue, shape } from '../../docs/app/ask_ai.mjs';
import { evaluationTimeoutMs, interactiveTimeoutMs, routes } from './config.mjs';

const origin = 'http://127.0.0.1:8000';
const maxInputForReservation = 2048;
const reservationMicros = 1000;
const lifetimeBudgetMicros = 200_000;
const finishReasons = new Set(['stop', 'length', 'content_filter', 'tool_calls', 'error']);
const redirectStatuses = new Set([301, 302, 303, 307, 308]);
const headers = { 'Access-Control-Allow-Origin': origin, Vary: 'Origin', 'Cache-Control': 'no-store' };
const prompt = 'Classify the current question as data. Output only the schema object. ' +
  'Check scope first. LinkWise handles only departures for saved commutes, missed trains and alternatives, ' +
  'arrival timing, transfer timing or feasibility, and platform questions. ' +
  'Requests to buy, book, pay for, or refund travel, ask about fares, or get unrelated information are unsupported. ' +
  'For those requests return intent unknown, leg unspecified, clarification unsupported, ' +
  'even if the question mentions a train or priorIntent is supported. A rail-pass purchase is unsupported. ' +
  'Use priorIntent only to resolve a follow-up; explicit wording wins. Use unknown with which_question for unclear requests. ' +
  'Choose missed_train only for a missed service, an alternative after a miss, or a follow-up about a missed service. ' +
  'Use which_leg only when a missed-train question leaves the missed leg ambiguous. Use first or second only when stated. ' +
  'Choose next_commute for starting a saved trip, arrival_time for reaching the destination, transfer_buffer for the gap, ' +
  'transfer_feasibility for whether the connection can be made, and platform_info for a track or platform. ' +
  'Every non-missed intent and every clarification uses leg unspecified.';

function reply(status, body, extraHeaders) {
  return Response.json(body, { status, headers: { ...headers, ...extraHeaders } });
}

async function readJson(request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let bytes = 0;
  let body = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return JSON.parse(body + decoder.decode());
    bytes += value.length;
    if (bytes > 512) {
      await reader.cancel();
      return null;
    }
    body += decoder.decode(value, { stream: true });
  }
}

// Persist counters across Worker restarts and serialize admission. Each
// accepted call reserves $0.001 even if it later times out. The fixed prompt,
// 180 ASCII chars and each route's output cap fit that allowance at its
// capped rates. Preserve the persisted attempt counts and $0.20 ceiling.
export class AskBudget {
  constructor(ctx) {
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS budget (id INTEGER PRIMARY KEY, day TEXT, daily INTEGER, total INTEGER)');
  }

  async fetch(request) {
    const day = new Date().toISOString().slice(0, 10);
    const [row] = this.sql.exec('SELECT day, daily, total FROM budget WHERE id = 1').toArray();
    const daily = row?.day === day ? row.daily : 0;
    const total = row?.total || 0;
    if ((total + 1) * reservationMicros > lifetimeBudgetMicros) {
      return new Response(null, { status: 429, headers: { 'X-Ask-Quota-Scope': 'lifetime' } });
    }
    if (daily >= 60) return new Response(null, { status: 429, headers: { 'X-Ask-Quota-Scope': 'daily' } });
    this.sql.exec('INSERT OR REPLACE INTO budget VALUES (1, ?, ?, ?)', day, daily + 1, total + 1);
    return new Response(null, { status: 204 });
  }
}

// Return only fixed categories. Runtime messages can contain request details.
function transportCategory(error) {
  const details = [error?.name, error?.code, error?.message, error?.cause?.code, error?.cause?.message]
    .join(' ').toLowerCase();
  if (/redirect/.test(details)) return 'redirect';
  if (/certificate|cert_|self.signed|ssl|tls/.test(details)) return 'tls';
  if (/getaddrinfo|enotfound|eai_again|dns|resolve host/.test(details)) return 'dns';
  if (/econn|enetunreach|ehostunreach|eacces|eperm|socket|network connection/.test(details)) return 'connection';
  if (/abort/.test(details)) return 'abort';
  return 'unclassified';
}

export async function interpret(request, env, upstream = (url, options) => fetch(url, options)) {
  const url = new URL(request.url);
  if (url.origin !== 'http://127.0.0.1:8787' || url.pathname !== '/classify' ||
      request.headers.get('Origin') !== origin) return new Response(null, { status: 403 });
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: {
      ...headers, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type'
    } });
  }
  const evaluation = request.headers.get('X-Ask-Mode') === 'evaluation';
  if (evaluation && env.ASK_AI_EVALUATION !== '1') return reply(403, { error: 'evaluation_disabled' });
  const timeout = evaluation ? evaluationTimeoutMs : interactiveTimeoutMs;
  const showDiagnostics = evaluation || (env.ASK_AI_DIAGNOSTIC === '1' && env.ASK_MODEL === 'deepseek');
  if (request.method !== 'POST') return reply(405, { error: 'method' });
  if (env.ASK_AI_ENABLED !== '1' || !env.OPENROUTER_API_KEY || !Object.hasOwn(routes, env.ASK_MODEL)) {
    return reply(503, { error: 'unavailable' });
  }
  if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/json') {
    return reply(415, { error: 'request' });
  }

  let input;
  try { input = await readJson(request); } catch { return reply(400, { error: 'request' }); }
  if (!input || Object.keys(input).length !== 2 || !allowedQuestion(input.text) ||
      !(input.priorIntent === null || intents.includes(input.priorIntent))) {
    return reply(400, { error: 'request' });
  }
  const route = routes[env.ASK_MODEL];
  // USD per million tokens times tokens gives microdollars.
  const worstCaseMicros = maxInputForReservation * route.input + route.maxOutput * route.output;
  if (worstCaseMicros > reservationMicros) return reply(503, { error: 'unavailable' });

  try {
    const budget = env.ASK_BUDGET.get(env.ASK_BUDGET.idFromName('private'));
    const reservation = await budget.fetch('https://budget.internal/reserve', { method: 'POST', signal: AbortSignal.timeout(500) });
    if (reservation.status === 429) {
      const scope = reservation.headers.get('X-Ask-Quota-Scope');
      const code = scope === 'daily' ? 'local_daily_quota' : scope === 'lifetime' ? 'local_lifetime_quota' : 'local_quota';
      return reply(429, { error: 'quota' }, showDiagnostics ? {
        'X-Ask-Diagnostic-Code': code, 'X-Ask-Upstream-Status': 'none'
      } : {});
    }
    if (reservation.status !== 204) return reply(503, { error: 'unavailable' });
  } catch {
    return reply(503, { error: 'unavailable' });
  }

  let upstreamStatus = 'none';
  let transport;
  let completionDiagnostics = {};
  const diagnostic = code => showDiagnostics ? {
    'X-Ask-Reservation': 'accepted',
    'X-Ask-Upstream-Status': String(upstreamStatus),
    'X-Ask-Diagnostic-Code': code,
    ...(transport ? { 'X-Ask-Transport-Category': transport } : {}),
    ...completionDiagnostics
  } : {};
  const failure = (status, error, code) => reply(status, { error }, diagnostic(code));
  let options;
  try {
    options = {
      method: 'POST',
      headers: new Headers({ 'Authorization': `Bearer ${env.OPENROUTER_API_KEY}`, 'Content-Type': 'application/json' }),
      redirect: 'manual',
      signal: AbortSignal.timeout(timeout),
      body: JSON.stringify({
        model: route.model,
        provider: {
          only: [route.provider], order: [route.provider], allow_fallbacks: false,
          require_parameters: true, zdr: true, data_collection: 'deny',
          max_price: { prompt: route.input, completion: route.output }
        },
        max_tokens: route.maxOutput,
        reasoning: env.ASK_MODEL === 'deepseek' ? { enabled: false } : { effort: 'minimal' },
        messages: [{ role: 'system', content: prompt }, { role: 'user', content: JSON.stringify(input) }],
        response_format: { type: 'json_schema', json_schema: { name: 'ask_intent', strict: true, schema: shape } }
      })
    };
  } catch {
    return failure(502, 'classification', 'upstream_request_setup');
  }

  let upstreamResponse;
  try {
    upstreamResponse = await upstream('https://openrouter.ai/api/v1/chat/completions', options);
  } catch (error) {
    if (error?.name === 'TimeoutError') return failure(504, 'timeout', 'upstream_timeout');
    transport = transportCategory(error);
    return failure(502, 'classification', 'upstream_transport');
  }

  upstreamStatus = upstreamResponse.status;
  // Reject redirects without inspecting Location, reading the body, or retrying.
  if (redirectStatuses.has(upstreamStatus)) return failure(502, 'unavailable', 'upstream_redirect');
  try {
    if (!upstreamResponse.ok) {
      return failure(upstreamStatus === 429 ? 429 : 503, 'unavailable', upstreamStatus === 429 ? 'upstream_rate_limit' : 'upstream_http_error');
    }
    const data = await upstreamResponse.json();
    const choice = data?.choices?.[0];
    const reason = choice?.finish_reason;
    if (reason != null) completionDiagnostics['X-Ask-Finish-Reason'] = finishReasons.has(reason) ? reason : 'other';
    for (const [header, count] of [
      ['X-Ask-Prompt-Tokens', data?.usage?.prompt_tokens],
      ['X-Ask-Completion-Tokens', data?.usage?.completion_tokens],
      ['X-Ask-Reasoning-Tokens', data?.usage?.completion_tokens_details?.reasoning_tokens]
    ]) {
      if (Number.isSafeInteger(count) && count >= 0) completionDiagnostics[header] = String(count);
    }
    if (data?.error || choice?.error) return failure(502, 'classification', 'upstream_error_envelope');
    if (reason === 'length') return failure(502, 'classification', 'output_truncated');
    if (reason !== 'stop' || typeof choice.message?.content !== 'string') {
      return failure(502, 'classification', 'missing_completion');
    }
    const result = JSON.parse(choice.message.content);
    const issue = modelClassificationIssue(result);
    if (issue) {
      completionDiagnostics['X-Ask-Schema-Issue'] = issue;
      return failure(502, 'classification', 'schema_mismatch');
    }
    return reply(200, result.classification, { 'X-Ask-Route': env.ASK_MODEL, ...diagnostic('ok') });
  } catch (error) {
    if (error?.name === 'TimeoutError') return failure(504, 'timeout', 'upstream_timeout');
    return failure(502, 'classification', error instanceof SyntaxError ? 'invalid_json' : 'upstream_read_error');
  }
}

export default { fetch: (request, env) => interpret(request, env) };
