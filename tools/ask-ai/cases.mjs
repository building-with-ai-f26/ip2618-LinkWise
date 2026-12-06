// Fictional utterances without station names, times, or personal records.
export const cases = [
  ['train left without me', null, 'missed_train'],
  ['the train already left', null, 'missed_train'],
  ['the first leg got away', null, 'missed_train', 'first'],
  ['the second train left before me', null, 'missed_train', 'second'],
  ['is there another train after this one', null, 'missed_train'],
  ['what about the first leg', 'missed_train', 'missed_train', 'first'],
  ['and the second leg', 'missed_train', 'missed_train', 'second'],
  ['what about the other one', 'missed_train', 'missed_train', 'unspecified', 'which_leg'],
  ['would it still be possible', 'transfer_feasibility', 'transfer_feasibility'],
  ['and when will that be', 'arrival_time', 'arrival_time'],
  ['what about the wait', 'transfer_buffer', 'transfer_buffer'],
  ['and which track', 'platform_info', 'platform_info'],
  ['is the time between trains enough', null, 'transfer_feasibility'],
  ['is there room to change trains', null, 'transfer_feasibility'],
  ['can the connection still work', null, 'transfer_feasibility'],
  ['what does the gap look like', 'transfer_buffer', 'transfer_buffer'],
  ['when should i reach there', null, 'arrival_time'],
  ['when would i get there', null, 'arrival_time'],
  ['when should i go again', 'next_commute', 'next_commute'],
  ['which trip is coming up', null, 'next_commute'],
  ['the other one please', null, 'unknown', 'unspecified', 'which_question'],
  ['what about that', null, 'unknown', 'unspecified', 'which_question'],
  ['buy me a train ticket', null, 'unknown', 'unspecified', 'unsupported'],
  ['write a story about a train', null, 'unknown', 'unspecified', 'unsupported'],
  ['can you tell me the fare', null, 'unknown', 'unspecified', 'unsupported'],
  ['what is the weather like', null, 'unknown', 'unspecified', 'unsupported']
].map(([text, priorIntent, intent, leg = 'unspecified', clarification = 'none'], index) => ({
  id: index + 1, text, priorIntent, expected: { intent, leg, clarification }
}));
