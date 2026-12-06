// A narrow vocabulary keeps arbitrary names, addresses and identifiers local.
const words = new Set((
  'a about after again all am and another are arrive at away be before between board bus by ' +
  'can catch change connection connections could departure depart did do does drop enough even first for from get getting go going got ' +
  'had has have here how if in into is it its late later leave left leg light long make me minutes miss missed much my need next no ' +
  'not now of on one only or other out path platform please rail reach ride run second should still subway tell than that the ' +
  'then there this tight time to today tomorrow too track train trains transfer trip turn wait was were what when where which will with ' +
  'would yes yet you your book buy ticket weather fare pay cost recipe show write story refund home walk around happened ' +
  'slipped gone already upcoming alternative possible switch update delay caught close gap take enough room thing line without work look like coming should i up'
).split(' '));

export const intents = [
  'missed_train', 'next_commute', 'transfer_feasibility', 'arrival_time',
  'transfer_buffer', 'platform_info'
];
// Define allowed combinations once for both the model schema and validation.
const variants = [
  { intent: ['missed_train'], leg: ['first', 'second', 'unspecified'], clarification: ['none'] },
  { intent: intents.filter(intent => intent !== 'missed_train'), leg: ['unspecified'], clarification: ['none'] },
  { intent: ['missed_train'], leg: ['unspecified'], clarification: ['which_leg'] },
  { intent: ['unknown'], leg: ['unspecified'], clarification: ['which_question', 'unsupported'] }
];
const fields = Object.keys(variants[0]);
const allowedValues = Object.fromEntries(fields.map(field => [
  field, new Set(variants.flatMap(variant => variant[field]))
]));

export const shape = {
  type: 'object',
  additionalProperties: false,
  required: ['classification'],
  properties: {
    classification: {
      anyOf: variants.map(variant => ({
        type: 'object',
        additionalProperties: false,
        required: fields,
        properties: Object.fromEntries(fields.map(field => [field, { type: 'string', enum: variant[field] }]))
      }))
    }
  }
};

function objectIssue(value, required) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return 'invalid_object';
  const missing = required.some(field => !Object.hasOwn(value, field));
  const extra = Object.keys(value).some(field => !required.includes(field));
  if (missing && extra) return 'missing_and_extra_fields';
  if (missing) return 'missing_fields';
  if (extra) return 'extra_fields';
  return null;
}

function classificationIssue(value) {
  const issue = objectIssue(value, fields);
  if (issue) return issue;
  if (fields.some(field => !allowedValues[field].has(value[field]))) return 'invalid_enum';
  return variants.some(variant => fields.every(field => variant[field].includes(value[field])))
    ? null : 'invalid_combination';
}

export function modelClassificationIssue(value) {
  return objectIssue(value, ['classification']) || classificationIssue(value.classification);
}

export function allowedQuestion(text) {
  return typeof text === 'string' && text.length <= 180 && /^[a-z ?!',.\-]+$/i.test(text) &&
    Boolean(text.match(/[a-z]+/i)) && text.toLowerCase().match(/[a-z]+/g).every(word => words.has(word));
}

export function validClassification(value) {
  return classificationIssue(value) === null;
}

export async function classifyLocally(text, priorIntent, localCommutes, request = fetch) {
  if (!allowedQuestion(text)) return null;
  // Reject known personal tokens even when they happen to be ordinary words.
  const questionWords = new Set(text.toLowerCase().match(/[a-z]+/g));
  const privateWords = localCommutes.flatMap(commute => [commute.name, commute.destinationLabel])
    .flatMap(value => String(value || '').toLowerCase().match(/[a-z]+/g) || []);
  if (privateWords.some(word => questionWords.has(word))) return null;

  try {
    const response = await request('http://127.0.0.1:8787/classify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, priorIntent: intents.includes(priorIntent) ? priorIntent : null }),
      credentials: 'omit',
      redirect: 'error',
      signal: AbortSignal.timeout(5200)
    });
    if (!response.ok) return null;
    const result = await response.json();
    return validClassification(result) ? result : null;
  } catch {
    return null;
  }
}
