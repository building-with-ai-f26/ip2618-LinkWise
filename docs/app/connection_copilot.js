/**
 * Connection Copilot — Conversational Assistant for LinkWise
 * 
 * Build 5 MVP: Deterministic intent parser that answers journey questions
 * using existing schedule calculations. NOT a generative AI system.
 * 
 * Supported question types:
 * - Transfer feasibility ("Can I make my connection?")
 * - Missed trains ("I missed my train")
 * - Arrival time ("What time will I arrive?")
 * - Transfer buffer ("How long do I have to transfer?")
 * - Platform information ("What track?")
 * - General help
 */

// ===========================================================================
// INTENT PATTERNS
// ===========================================================================

const INTENT_PATTERNS = {
  // Transfer feasibility
  transfer_feasibility: [
    /can i (make|catch|get) (my|the) (connection|transfer|path|train)/i,
    /will i make (my|the) (connection|transfer|path)/i,
    /is (my|the) (connection|transfer) (possible|feasible|tight)/i,
    /do i have (enough )?time (to|for) (the )?(transfer|connection)/i,
    /transfer (possible|feasible|doable|tight)/i
  ],
  
  // Missed train
  missed_train: [
    /i (missed|miss) (my|the) (train|light rail|path|hblr)/i,
    /(missed|miss) (my|the) (train|light rail|path|hblr)/i,
    /what('s| is) (the )?next (train|light rail)/i,
    /when('s| is) (the )?next (train|departure)/i,
    /alternative/i
  ],
  
  // Arrival time
  arrival_time: [
    /what time (will i|do i) (arrive|get there)/i,
    /when (will i|do i) (arrive|get there)/i,
    /will i get there/i,
    /arrival time/i,
    /eta/i,
    /how long (is|does) (the|my) (trip|commute|journey)/i,
    /how long will (the|my) (trip|commute|journey) (take|be)/i,
    /total (time|duration)/i
  ],
  
  // Transfer buffer
  transfer_buffer: [
    /how (much|long) (time )?do i have/i,
    /how long until/i,
    /how long between/i,
    /transfer (time|buffer|window)/i,
    /how long (at|for) (the )?(transfer|connection)/i,
    /buffer/i
  ],
  
  // Platform information
  platform_info: [
    /(what|which) (track|platform)/i,
    /where (do|does) (my|the) (train|path) (leave|depart)/i,
    /platform (number|assignment)/i,
    /track (number|assignment)/i
  ],
  
  // Help / unclear
  help: [
    /help/i,
    /what can you (do|tell me)/i,
    /how (do|does) this work/i,
    /commands/i
  ]
};

// ===========================================================================
// INTENT MATCHING
// ===========================================================================

/**
 * Parse user input and return the most likely intent
 * @param {string} input - User's question
 * @returns {{intent: string, confidence: number}}
 */
function parseIntent(input) {
  if (!input || typeof input !== 'string') {
    return { intent: 'unknown', confidence: 0 };
  }
  
  const normalized = input.trim().toLowerCase();
  
  // Try each intent's patterns
  for (const [intent, patterns] of Object.entries(INTENT_PATTERNS)) {
    for (const pattern of patterns) {
      if (pattern.test(normalized)) {
        return { intent, confidence: 0.9 };
      }
    }
  }
  
  // No match
  return { intent: 'unknown', confidence: 0 };
}

// ===========================================================================
// RESPONSE GENERATION
// ===========================================================================

/**
 * Generate a response based on intent and commute context
 * @param {{intent: string}} parsed - Parsed intent
 * @param {object} commute - Active saved commute
 * @param {Date} now - Current time
 * @param {object} deps - Dependencies: { calculateJourneyMetrics, legStatus, ScheduleService, etc. }
 * @returns {{text: string, card: object|null, suggestions: string[]}}
 */
function generateResponse(parsed, commute, now, deps) {
  const { intent } = parsed;
  
  // No active commute
  if (!commute) {
    return {
      text: "I don't see a saved commute selected. Try creating or selecting a commute first.",
      card: null,
      suggestions: []
    };
  }
  
  // Route handlers by intent
  switch (intent) {
    case 'transfer_feasibility':
      return handleTransferFeasibility(commute, now, deps);
    
    case 'missed_train':
      return handleMissedTrain(commute, now, deps);
    
    case 'arrival_time':
      return handleArrivalTime(commute, now, deps);
    
    case 'transfer_buffer':
      return handleTransferBuffer(commute, now, deps);
    
    case 'platform_info':
      return handlePlatformInfo(commute, now, deps);
    
    case 'help':
      return handleHelp();
    
    case 'unknown':
    default:
      return handleUnknown();
  }
}

/**
 * Handle transfer feasibility questions
 */
function handleTransferFeasibility(commute, now, deps) {
  const { calculateJourneyMetrics } = deps;
  const metrics = calculateJourneyMetrics(commute, 0, now);
  
  if (!metrics) {
    return {
      text: "I can't calculate transfer timing right now. Try selecting a different commute or checking back later.",
      card: null,
      suggestions: ["What time will I arrive?", "Help"]
    };
  }
  
  // Single-leg commute (no transfer)
  if (commute.legs.length === 1) {
    return {
      text: "This commute doesn't have a transfer — it's a single direct trip.",
      card: null,
      suggestions: ["What time will I arrive?"]
    };
  }
  
  // Check transfer timing
  if (!metrics.transferMin || !metrics.transferStation) {
    return {
      text: "I don't have complete transfer timing for this journey yet.",
      card: null,
      suggestions: ["What time will I arrive?", "Help"]
    };
  }
  
  const transferMin = metrics.transferMin;
  const station = metrics.transferStation;
  
  let feasibility, explanation;
  
  if (transferMin >= 7) {
    feasibility = "Yes, comfortable";
    explanation = `You have **${transferMin} minutes** to transfer at **${station}**. That's a comfortable connection with time to spare.`;
  } else if (transferMin >= 4) {
    feasibility = "Yes, but tight";
    explanation = `You have **${transferMin} minutes** to transfer at **${station}**. That's tight but feasible if you're familiar with the station.`;
  } else if (transferMin >= 0) {
    feasibility = "Very tight";
    explanation = `You have only **${transferMin} minutes** to transfer at **${station}**. That's very tight — you'd need to rush and know exactly where to go.`;
  } else {
    feasibility = "Not feasible";
    explanation = `The timing shows **${Math.abs(transferMin)} minutes late** for your connection at **${station}**. This connection isn't feasible with the current schedule.`;
  }
  
  // Build connection card
  const card = {
    type: 'transfer',
    station: station,
    arriveAt: metrics.firstArr ? formatTime(metrics.firstArr) : null,
    departAt: metrics.secondDep ? formatTime(metrics.secondDep) : null,
    transferMin: transferMin,
    feasibility: feasibility,
    dataSource: getDataSourceLabel(commute, deps)
  };
  
  return {
    text: explanation,
    card: card,
    suggestions: ["What time will I arrive?", "I missed my train"]
  };
}

/**
 * Handle missed train questions
 */
function handleMissedTrain(commute, now, deps) {
  const { ScheduleService } = deps;
  
  if (!commute || !commute.legs || !commute.legs[0]) {
    return {
      text: "I need a saved commute to find alternatives.",
      card: null,
      suggestions: []
    };
  }
  
  const firstLeg = commute.legs[0];
  const serviceId = firstLeg.serviceId;
  
  // Get next departures
  const departures = ScheduleService.upcomingDepartures(serviceId, now, { lookaheadDays: 1 });
  
  if (!departures || departures.length === 0) {
    return {
      text: "I can't find upcoming departures right now. The schedule might be unavailable.",
      card: null,
      suggestions: ["Help"]
    };
  }
  
  // Get the next train (skip the one they just missed)
  const nextTrain = departures[1] || departures[0]; // Second train if available, otherwise first
  
  if (!nextTrain) {
    return {
      text: "I don't see another departure in the near future. Check back or try a different route.",
      card: null,
      suggestions: []
    };
  }
  
  const minUntil = Math.round((nextTrain.when - now) / 60000);
  const serviceInfo = ScheduleService.describeService(serviceId);
  
  const explanation = minUntil > 0
    ? `The next ${serviceInfo?.operatorName || 'train'} departs in **${minUntil} minutes** at **${formatTime(nextTrain.when)}**${nextTrain.headsign ? ` toward ${nextTrain.headsign}` : ''}.`
    : `The next ${serviceInfo?.operatorName || 'train'} departs at **${formatTime(nextTrain.when)}**${nextTrain.headsign ? ` toward ${nextTrain.headsign}` : ''}.`;
  
  const card = {
    type: 'departure',
    station: serviceInfo?.originName || firstLeg.station,
    departAt: formatTime(nextTrain.when),
    headsign: nextTrain.headsign || null,
    operator: serviceInfo?.operatorName || null,
    dataSource: getDataSourceLabel(commute, deps)
  };
  
  return {
    text: explanation,
    card: card,
    suggestions: ["Can I make my connection?", "What time will I arrive?"]
  };
}

/**
 * Handle arrival time questions
 */
function handleArrivalTime(commute, now, deps) {
  const { calculateJourneyMetrics } = deps;
  const metrics = calculateJourneyMetrics(commute, 0, now);
  
  if (!metrics || !metrics.finalArr) {
    return {
      text: "I don't have complete arrival information for this journey right now.",
      card: null,
      suggestions: ["Can I make my connection?", "Help"]
    };
  }
  
  const arrivalTime = formatTime(metrics.finalArr);
  const totalMin = metrics.totalMin || Math.round((metrics.finalArr - metrics.firstDep) / 60000);
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  
  let durationText;
  if (hours > 0) {
    durationText = mins > 0 ? `${hours} hour${hours > 1 ? 's' : ''} ${mins} minutes` : `${hours} hour${hours > 1 ? 's' : ''}`;
  } else {
    durationText = `${mins} minutes`;
  }
  
  const explanation = `You'll arrive at **${arrivalTime}**. Total journey time: **${durationText}**.`;
  
  const card = {
    type: 'arrival',
    arriveAt: arrivalTime,
    totalMin: totalMin,
    departAt: metrics.firstDep ? formatTime(metrics.firstDep) : null,
    dataSource: getDataSourceLabel(commute, deps)
  };
  
  return {
    text: explanation,
    card: card,
    suggestions: ["Can I make my connection?", "How long do I have to transfer?"]
  };
}

/**
 * Handle transfer buffer questions
 */
function handleTransferBuffer(commute, now, deps) {
  const { calculateJourneyMetrics } = deps;
  const metrics = calculateJourneyMetrics(commute, 0, now);
  
  if (!metrics) {
    return {
      text: "I can't calculate transfer timing right now.",
      card: null,
      suggestions: ["What time will I arrive?", "Help"]
    };
  }
  
  if (commute.legs.length === 1) {
    return {
      text: "This commute doesn't have a transfer — it's a single trip.",
      card: null,
      suggestions: ["What time will I arrive?"]
    };
  }
  
  if (!metrics.transferMin || !metrics.transferStation) {
    return {
      text: "I don't have complete transfer information for this journey.",
      card: null,
      suggestions: []
    };
  }
  
  const transferMin = metrics.transferMin;
  const station = metrics.transferStation;
  
  const explanation = `You have **${transferMin} minutes** to transfer at **${station}** between your arriving and departing trains.`;
  
  const card = {
    type: 'transfer',
    station: station,
    arriveAt: metrics.firstArr ? formatTime(metrics.firstArr) : null,
    departAt: metrics.secondDep ? formatTime(metrics.secondDep) : null,
    transferMin: transferMin,
    feasibility: transferMin >= 7 ? "Comfortable" : transferMin >= 4 ? "Tight" : "Very tight",
    dataSource: getDataSourceLabel(commute, deps)
  };
  
  return {
    text: explanation,
    card: card,
    suggestions: ["Can I make my connection?", "What time will I arrive?"]
  };
}

/**
 * Handle platform information questions
 */
function handlePlatformInfo(commute, now, deps) {
  // Platform information is NOT available in current dataset
  return {
    text: "Platform and track assignments aren't available in the current schedule data. I can only tell you departure times and transfer timing.",
    card: null,
    suggestions: ["What time will I arrive?", "Can I make my connection?"]
  };
}

/**
 * Handle help requests
 */
function handleHelp() {
  return {
    text: "I can help you understand your commute! Try asking:\n\n• \"Can I make my connection?\"\n• \"What time will I arrive?\"\n• \"I missed my train\"\n• \"How long do I have to transfer?\"",
    card: null,
    suggestions: ["Can I make my connection?", "What time will I arrive?", "I missed my train"]
  };
}

/**
 * Handle unknown questions
 */
function handleUnknown() {
  return {
    text: "I'm not sure how to help with that. I specialize in answering questions about your saved commute's timing, transfers, and connections.",
    card: null,
    suggestions: ["Help", "Can I make my connection?", "What time will I arrive?"]
  };
}

// ===========================================================================
// HELPERS
// ===========================================================================

/**
 * Format time as "h:mm AM/PM"
 */
function formatTime(date) {
  if (!date) return null;
  const d = new Date(date);
  let h = d.getHours();
  const m = String(d.getMinutes()).padStart(2, '0');
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${h}:${m} ${ampm}`;
}

/**
 * Get data source label for a commute
 */
function getDataSourceLabel(commute, deps) {
  if (!commute || !commute.legs || !commute.legs[0]) return 'UNKNOWN';
  
  const { legStatus } = deps;
  const status = legStatus(commute.legs[0], new Date());
  
  return status; // Returns LIVE, DEMO, SCHEDULED, MOCK, or UNAVAILABLE
}

// ===========================================================================
// EXPORTS (for testing and app integration)
// ===========================================================================

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    parseIntent,
    generateResponse,
    INTENT_PATTERNS
  };
}
