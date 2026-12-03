# Private Ask AI prototype

LinkWise still runs the same deterministic Ask parser first. The optional local Worker interprets only questions the parser does not recognize. It returns a supported intent, an optional first or second leg reference for missed trains, or a clarification code. The browser validates the result and computes and renders the answer locally. The local engine owns every transit time and source label, including LIVE, SCHEDULED, DEMO, MOCK, and UNAVAILABLE.

## Local setup

1. Use a current Wrangler CLI and a dedicated OpenRouter key. In OpenRouter, set a small credit limit, leave auto top-up off, and disable prompt logging. Use a disposable browser profile and synthetic data.
2. Create `tools/ask-ai/.dev.vars` with `OPENROUTER_API_KEY="<your dedicated key>"`. This file and Wrangler's local quota state are Git-ignored. Keep the key in that file.
3. From the repo root, run these commands in separate terminals:

   ```sh
   python3 -m http.server 8000 --bind 127.0.0.1 --directory docs/app
   cd tools/ask-ai && npx wrangler dev --ip 127.0.0.1 --port 8787 --var ASK_AI_ENABLED:1 --var ASK_MODEL:deepseek
   ```

4. Open `http://127.0.0.1:8000/` and turn on **AI interpretation** in Ask. The switch is off on page load and appears only on this local origin. You can turn it off at any time. Create a synthetic commute, open Ask, and try “train left without me.” A routine supported question such as “What time will I arrive?” still uses the local parser.
5. To stop AI calls, close the Worker or restart it without the `ASK_AI_ENABLED:1` override. The Worker and the browser both default to disabled.

The Worker accepts only the loopback URL and exact local browser origin. CORS is a browser boundary. Other software running on this machine can call the local endpoint, so use a dedicated capped key even during development. There is no public deployment route or preview URL in this configuration.

## Evaluation

| Choice | Pinned model and provider | Input / output per million tokens |
|---|---|---:|
| Preferred | DeepSeek V4.1 Flash 1017 `deepseek/deepseek-v4.1-flash-1017`, `river` | $0.12 / $0.48 |
| Comparison | GPT-5 Nano `openai/gpt-5-nano-2025-08-07`, `openai` | $0.05 / $0.40 |
| Comparison | Gemini 3.1 Flash Lite `google/gemini-3.1-flash-lite`, `google-vertex/global` | $0.25 / $1.50 |

OpenRouter lists River as serving the 1017 snapshot and reports zero retention and no training for River. River documents JSON Schema outputs and a non-reasoning mode. The Worker explicitly requests that OpenRouter disable reasoning for this route. The Worker pins River and requires structured-output support, zero data retention, and denied data collection. If OpenRouter cannot satisfy all the constraints, Ask falls back to its deterministic response. Account-specific eligibility still needs live verification. [OpenRouter route pricing](https://openrouter.ai/deepseek/deepseek-v4.1-flash-1017) · [OpenRouter provider policies](https://openrouter.ai/providers) · [River API controls](https://docs.river.ai/guides/inference-controls/)

The 26 synthetic cases cover missed trains, first/second leg follow-ups, ambiguous references, arrival and transfer questions, and unsupported requests. The deterministic parser matched 7 of 26 expected intent labels. It returned unknown on 19 cases with a supported expected intent. These fixtures emphasize paraphrases and follow-ups and do not estimate general usage accuracy. Mocked responses exercise the request/response path but measure no model accuracy or latency. Model performance remains unmeasured until the live evaluation runs.

Interactive Ask keeps its 4.2-second upstream timeout. For a private evaluation, restart the loopback Worker with `--var ASK_AI_EVALUATION:1` alongside `--var ASK_AI_ENABLED:1` and the model argument. Only requests explicitly marked as evaluation requests get the 12-second upstream timeout. Both modes share the same persisted budget. Start with three fixtures:

```sh
node tools/ask-ai/evaluate.mjs deepseek --limit 3
```

Use `--cases 9,12,16,22,23` for a five-fixture schema check. It covers contextual feasibility, track, transfer buffer, clarification, and unsupported requests. After reviewing the small run, omit the selection flag to run all 26 fixtures. Each run is sequential, pauses one second between requests, and stops at the first 429. A local daily quota resets at midnight UTC. The lifetime cap survives restarts. Allow enough unused quota for the run and preserve the persisted quota state. An upstream 429 also stops the run. Wait for the upstream limit to clear before starting a new one. Nano and Gemini remain available for explicit comparisons using matching Worker and evaluator model arguments.

The three-question run can reserve up to $0.003 and the full run up to $0.026. At the capped DeepSeek prices and conservative token bounds, the estimated inference maxima are about $0.00221 and $0.01917 respectively, excluding credit purchase fees.

The evaluator reports the local baseline, schema-valid response count over all attempts, intent accuracy, exact intent/leg/clarification accuracy, recoveries among locally unresolved cases, and local round-trip p50/p95 latency for schema-valid responses. It emits fixture IDs, status, sanitized failure codes, confirmed reservations, finish reasons, fixed schema issue codes, validated labels, and token counts when reported. The output-cap indicator is unknown when completion usage is missing. A successful response must identify the configured route for the requested run. If live access is unavailable, results stay unmeasured. Run the mocked checks with `node tests/private_ask_ai.test.mjs`.

## Data and spend controls

- The browser sends only eligible English wording and the previous supported intent for the same active journey and leg. A narrow vocabulary blocks punctuation such as email separators, numbers, and unrecognized words. Tokens in saved names and destination labels are blocked locally. The worker independently validates the vocabulary, size, and request shape. Ordinary words can still contain meaning, so use synthetic wording during the private pilot. No journey records, timetable rows, transcript history, IDs, or station details are attached.
- The Worker does not log bodies, disables observability, uses a 512-byte request limit, caps DeepSeek at 1,024 output tokens and comparison routes at 256, and applies a 4.2-second interactive or 12-second evaluation upstream timeout. It returns generic failures. The browser keeps existing replay masking and sends only the intent to PostHog.
- The local SQLite Durable Object reserves $0.001 per upstream attempt, including failures. It admits up to 60 attempts per UTC day and 200 total per persisted local state. The total reservation ceiling is $0.20, with no automatic retries. The DeepSeek estimate is $0.00073728 per attempt at the price caps of $0.12 input and $0.48 output per million tokens, using the conservative 2,048-token input allowance and 1,024-token output cap. The existing $0.001 reservation covers it. The Worker checks each route against that reservation before admission. Resetting local Wrangler state resets the counters, so retain the independent OpenRouter key limit. The estimate excludes infrastructure and credit purchase fees.

## Required before any public release

Keep the prototype private until a separate release review. A public endpoint needs a verified identity or server-verified Turnstile admission, short-lived scoped sessions and replay protections, per-session and coarse abuse throttles, atomic cross-location spend reservations and global quotas, and an independently capped production key. Add a kill switch, alerts for quota and spend anomalies, request and CPU limits, and a fail-closed path if quota storage is unavailable. Verify that provider restrictions fail closed, run a privacy and logging review, and require explicit opt-in and a data-handling notice. Retest deterministic fallback, accessible browser behavior, and PostHog masking using synthetic data. Keep restricted timetable files local.
