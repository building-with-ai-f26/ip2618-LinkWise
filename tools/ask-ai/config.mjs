export const routes = Object.freeze({
  deepseek: { model: 'deepseek/deepseek-v4.1-flash-1017', provider: 'river', input: 0.12, output: 0.48, maxOutput: 1024 },
  nano: { model: 'openai/gpt-5-nano-2025-08-07', provider: 'openai', input: 0.05, output: 0.40, maxOutput: 256 },
  gemini: { model: 'google/gemini-3.1-flash-lite', provider: 'google-vertex/global', input: 0.25, output: 1.50, maxOutput: 256 }
});
export const interactiveTimeoutMs = 4200;
export const evaluationTimeoutMs = 12000;
