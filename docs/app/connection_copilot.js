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
// TIME & RECURRENCE UTILITIES
// ===========================================================================

/**
 * Get day of week name for a date (0=Sunday, 1=Monday, etc.)
 */
function getDayName(date) {
  const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  return days[date.getDay()];
}

/**
 * Check if a commute is scheduled for today
 */
function isScheduledToday(commute, now) {
  if (!commute || !commute.recurrence) return false;
  const today = getDayName(now);
  return commute.recurrence.includes(today);
}

/**
 * Categorize time of day (for distinguishing morning vs evening commutes)
 */
function getTimeCategory(date) {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 22) return 'evening';
  return 'night';
}

/**
 * Calculate proximity score for a departure time relative to now
 * Returns a score where lower = more likely to be the missed train
 */
function calculateProximityScore(departureTime, now) {
  const diffMs = departureTime - now;
  const diffMin = diffMs / 60000;
  
  // Recently passed departures (within last 30 min) are most likely
  if (diffMin >= -30 && diffMin < 0) {
    return Math.abs(diffMin); // 0-30, lower is better
  }
  
  // Future departures are less likely to be "missed"
  if (diffMin >= 0 && diffMin < 15) {
    return 100 + diffMin; // User might be asking hypothetically
  }
  
  // Far past departures are unlikely
  if (diffMin < -30) {
    return 500 + Math.abs(diffMin);
  }
  
  // Far future
  return 1000 + diffMin;
}

// ===========================================================================
// CONTEXT-AWARE COMMUTE RESOLUTION
// ===========================================================================

/**
 * Check if today is a weekday (Mon-Fri)
 */
function isWeekday(date) {
  const day = date.getDay();
  return day >= 1 && day <= 5; // 1=Monday, 5=Friday
}

/**
 * Resolve relevant commutes from saved data based on current day/time
 * SCOPE: Monday-Friday only for MVP
 */
function resolveRelevantCommutes(now, deps) {
  const { getSavedCommutes } = deps;
  
  if (!getSavedCommutes) {
    return [];
  }
  
  // MVP scope: weekdays only
  if (!isWeekday(now)) {
    return [];
  }
  
  const allCommutes = getSavedCommutes();
  if (!allCommutes || allCommutes.length === 0) {
    return [];
  }
  
  // Filter to commutes scheduled for today
  const todaysCommutes = allCommutes.filter(c => isScheduledToday(c, now));
  
  return todaysCommutes;
}

/**
 * Infer which leg of a multi-leg commute was most likely missed
 * Returns { legIndex, confidence, departure } or null
 */
function inferMissedLeg(commute, now, deps) {
  const { ScheduleService, commutePlan } = deps;
  
  if (!commute || !commute.legs || commute.legs.length === 0) {
    return null;
  }
  
  // For single-leg, it's unambiguous
  if (commute.legs.length === 1) {
    const plan = commutePlan ? commutePlan(commute, now) : null;
    return {
      legIndex: 0,
      confidence: 'high',
      departure: plan?.board || null,
      reason: 'single-leg'
    };
  }
  
  // For multi-leg, analyze each leg's proximity to current time
  const candidates = [];
  
  for (let i = 0; i < commute.legs.length; i++) {
    const leg = commute.legs[i];
    
    // Get scheduled departure for this leg
    let scheduledDep = null;
    
    if (i === 0 && commutePlan) {
      const plan = commutePlan(commute, now);
      if (plan?.feasible && plan.board) {
        scheduledDep = plan.board;
      }
    } else if (i > 0 && deps.calculateJourneyMetrics) {
      // For subsequent legs, use metrics
      const metrics = deps.calculateJourneyMetrics(commute, 0, now);
      if (i === 1 && metrics?.secondDep) {
        scheduledDep = metrics.secondDep;
      }
    }
    
    if (scheduledDep) {
      const score = calculateProximityScore(scheduledDep, now);
      candidates.push({
        legIndex: i,
        departure: scheduledDep,
        proximityScore: score
      });
    }
  }
  
  if (candidates.length === 0) {
    return null;
  }
  
  // Sort by proximity score (lower = better)
  candidates.sort((a, b) => a.proximityScore - b.proximityScore);
  
  const best = candidates[0];
  const secondBest = candidates[1];
  
  // High confidence if the best candidate is significantly better than alternatives
  let confidence = 'high';
  if (secondBest && Math.abs(best.proximityScore - secondBest.proximityScore) < 10) {
    confidence = 'low'; // Too close to call
  }
  
  return {
    legIndex: best.legIndex,
    confidence,
    departure: best.departure,
    proximityScore: best.proximityScore,
    reason: `proximity-${confidence}`,
    alternatives: candidates.slice(1)
  };
}

/**
 * Resolve which commute and leg the user is referring to
 * Returns { commute, legIndex, confidence, reason } or null
 */
function resolveMissedTrainContext(now, deps, explicitCommute) {
  // If user has an explicit active commute, use it
  if (explicitCommute) {
    const inference = inferMissedLeg(explicitCommute, now, deps);
    if (inference) {
      return {
        commute: explicitCommute,
        legIndex: inference.legIndex,
        confidence: inference.confidence,
        departure: inference.departure,
        reason: `explicit-commute-${inference.reason}`,
        alternatives: inference.alternatives
      };
    }
  }
  
  // Otherwise, resolve from saved commutes
  const relevantCommutes = resolveRelevantCommutes(now, deps);
  
  if (relevantCommutes.length === 0) {
    return null; // No commutes scheduled today
  }
  
  if (relevantCommutes.length === 1) {
    // Single commute today
    const inference = inferMissedLeg(relevantCommutes[0], now, deps);
    if (inference) {
      return {
        commute: relevantCommutes[0],
        legIndex: inference.legIndex,
        confidence: inference.confidence,
        departure: inference.departure,
        reason: `single-today-${inference.reason}`,
        alternatives: inference.alternatives
      };
    }
  }
  
  // Multiple commutes today - use time-of-day heuristic
  const timeCategory = getTimeCategory(now);
  
  // Score each commute by relevance
  const scored = relevantCommutes.map(commute => {
    const inference = inferMissedLeg(commute, now, deps);
    if (!inference) return null;
    
    // Prefer commutes whose first leg matches current time category
    let categoryBonus = 0;
    if (inference.departure) {
      const depCategory = getTimeCategory(inference.departure);
      if (depCategory === timeCategory) {
        categoryBonus = -50; // Bonus (lower score is better)
      }
    }
    
    return {
      commute,
      legIndex: inference.legIndex,
      confidence: inference.confidence,
      departure: inference.departure,
      score: inference.proximityScore + categoryBonus,
      alternatives: inference.alternatives
    };
  }).filter(Boolean);
  
  if (scored.length === 0) {
    return null;
  }
  
  scored.sort((a, b) => a.score - b.score);
  
  const best = scored[0];
  const secondBest = scored[1];
  
  // If multiple commutes are similarly likely, reduce confidence
  let finalConfidence = best.confidence;
  if (secondBest && Math.abs(best.score - secondBest.score) < 20) {
    finalConfidence = 'low';
  }
  
  return {
    commute: best.commute,
    legIndex: best.legIndex,
    confidence: finalConfidence,
    departure: best.departure,
    reason: `multi-today-${timeCategory}`,
    alternatives: best.alternatives,
    otherCommutes: scored.slice(1).map(s => ({ commute: s.commute, score: s.score }))
  };
}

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
  
  // Route handlers by intent
  switch (intent) {
    case 'transfer_feasibility':
      // These intents require an active commute
      if (!commute) {
        return {
          text: "I don't see a saved commute selected. Try creating or selecting a commute first.",
          card: null,
          suggestions: []
        };
      }
      return handleTransferFeasibility(commute, now, deps);
    
    case 'missed_train':
      // This intent can resolve commute from context
      return handleMissedTrain(commute, now, deps);
    
    case 'arrival_time':
    case 'transfer_buffer':
    case 'platform_info':
      // These intents require an active commute
      if (!commute) {
        return {
          text: "I don't see a saved commute selected. Try creating or selecting a commute first.",
          card: null,
          suggestions: []
        };
      }
      if (intent === 'arrival_time') return handleArrivalTime(commute, now, deps);
      if (intent === 'transfer_buffer') return handleTransferBuffer(commute, now, deps);
      if (intent === 'platform_info') return handlePlatformInfo(commute, now, deps);
      break;
    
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
 * Handle missed train questions with context-aware inference
 */
function handleMissedTrain(commute, now, deps) {
  const { ScheduleService, commutePlan, selectLegDepartures, calculateJourneyMetrics } = deps;
  
  // Try to resolve context from saved commutes if no explicit commute provided
  let resolvedContext = null;
  
  if (!commute) {
    // Check if weekend (MVP scope: weekdays only)
    if (!isWeekday(now)) {
      return {
        text: "Automatic commute assistance currently supports Monday–Friday journeys.",
        card: null,
        suggestions: ["Help"]
      };
    }
    
    // No explicit commute - try to infer from saved data
    resolvedContext = resolveMissedTrainContext(now, deps, null);
    
    if (!resolvedContext) {
      // No commutes scheduled today
      const relevantCommutes = resolveRelevantCommutes(now, deps);
      const { getSavedCommutes } = deps;
      const allCommutes = getSavedCommutes ? getSavedCommutes() : [];
      
      if (allCommutes.length === 0) {
        return {
          text: "I don't see any saved commutes. Create a commute first so I can help you with alternatives.",
          card: null,
          suggestions: []
        };
      }
      
      const today = getDayName(now);
      return {
        text: `I don't see any commutes scheduled for ${today}. Which saved commute are you referring to?`,
        card: null,
        suggestions: allCommutes.slice(0, 3).map(c => `My ${c.name} commute`)
      };
    }
    
    commute = resolvedContext.commute;
  } else {
    // Explicit commute provided - infer which leg
    resolvedContext = resolveMissedTrainContext(now, deps, commute);
  }
  
  if (!resolvedContext || !commute || !commute.legs || !commute.legs[0]) {
    return {
      text: "I need a saved commute to find alternatives.",
      card: null,
      suggestions: []
    };
  }
  
  // Check confidence in the inference
  const { legIndex, confidence, departure, alternatives } = resolvedContext;
  
  // If confidence is low and there are clear alternatives, ask for clarification
  if (confidence === 'low' && alternatives && alternatives.length > 0 && commute.legs.length > 1) {
    const originalMetrics = calculateJourneyMetrics ? calculateJourneyMetrics(commute, 0, now) : null;
    const options = [];
    
    // Build options for each leg
    for (let i = 0; i < commute.legs.length; i++) {
      const legInfo = ScheduleService.describeService(commute.legs[i].serviceId);
      let legTime = '';
      if (i === 0 && originalMetrics?.firstDep) {
        legTime = formatTime(originalMetrics.firstDep);
      } else if (i === 1 && originalMetrics?.secondDep) {
        legTime = formatTime(originalMetrics.secondDep);
      }
      
      const optionText = `${legInfo?.operatorName || 'train'} from ${legInfo?.originName || commute.legs[i].station}${legTime ? ', ' + legTime : ''}`;
      options.push({
        text: optionText,
        suggestion: `I missed my ${legInfo?.operatorName || 'train from ' + (legInfo?.originName || commute.legs[i].station)}`
      });
    }
    
    const optionsText = options.map((o, i) => `• **${o.text}**`).join('\n');
    const suggestions = options.map(o => o.suggestion);
    
    return {
      text: `I see multiple possible trains around this time. Which one did you miss?\n\n${optionsText}`,
      card: null,
      suggestions
    };
  }
  
  // High confidence or single-leg: proceed with the inferred leg
  // legIndex already destructured from resolvedContext above
  const leg = commute.legs[legIndex];
  const serviceId = leg.serviceId;
  
  // Use the inferred planned departure
  const plannedDeparture = resolvedContext.departure;
  
  // Build assumption statement for high-confidence auto-inference
  let assumptionPrefix = '';
  if (confidence === 'high' && commute.legs.length > 1) {
    const serviceInfo = ScheduleService.describeService(serviceId);
    const timeStr = plannedDeparture ? formatTime(plannedDeparture) : '';
    assumptionPrefix = `Assuming you missed your **${timeStr}** ${serviceInfo?.operatorName || 'train'} from **${serviceInfo?.originName || leg.station}**. `;
  }
  
  // If we don't have a planned departure, use current time as fallback
  const searchAfter = plannedDeparture || now;
  
  // Get next departures AFTER the planned/missed departure
  const departures = ScheduleService.upcomingDepartures(serviceId, searchAfter, { lookaheadDays: 2 });
  
  if (!departures || departures.length === 0) {
    return {
      text: "I can't find upcoming departures for this route. The schedule might be unavailable.",
      card: null,
      suggestions: ["Help"]
    };
  }
  
  // Find the FIRST departure strictly AFTER the planned departure
  // (departures[0] might be the planned departure itself if searchAfter is exact)
  let nextTrain = null;
  for (const dep of departures) {
    if (plannedDeparture && dep.when.getTime() === plannedDeparture.getTime()) {
      continue; // Skip the exact planned departure (the one that was missed)
    }
    nextTrain = dep;
    break;
  }
  
  if (!nextTrain) {
    return {
      text: "I don't see another departure for this route in the schedule.",
      card: null,
      suggestions: []
    };
  }
  
  const serviceInfo = ScheduleService.describeService(serviceId);
  
  // Build explanation
  let explanation;
  if (plannedDeparture) {
    const missedTime = formatTime(plannedDeparture);
    const nextTime = formatTime(nextTrain.when);
    const delayMin = Math.round((nextTrain.when - plannedDeparture) / 60000);
    
    // Start with assumption prefix if auto-inferred multi-leg
    if (assumptionPrefix) {
      // Assumption already states what was missed, go straight to next train
      explanation = assumptionPrefix;
      explanation += `The next departure is at **${nextTime}**`;
    } else {
      // No assumption, state what was missed
      explanation = `You missed the **${missedTime}** ${serviceInfo?.operatorName || 'train'} from **${serviceInfo?.originName || leg.station}**. The next departure is at **${nextTime}**`;
    }
    if (nextTrain.headsign) {
      explanation += ` toward ${nextTrain.headsign}`;
    }
    explanation += ` (**${delayMin} minutes later** than planned).`;
  } else {
    // Fallback if we couldn't get planned departure
    const minUntil = Math.round((nextTrain.when - now) / 60000);
    explanation = minUntil > 0
      ? `The next ${serviceInfo?.operatorName || 'train'} from **${serviceInfo?.originName || leg.station}** departs in **${minUntil} minutes** at **${formatTime(nextTrain.when)}**`
      : `The next ${serviceInfo?.operatorName || 'train'} from **${serviceInfo?.originName || leg.station}** departs at **${formatTime(nextTrain.when)}**`;
    
    if (nextTrain.headsign) {
      explanation += ` toward ${nextTrain.headsign}`;
    }
    explanation += '.';
  }
  
  // Try to recompute downstream journey if multi-leg
  let updatedArrival = null;
  let arrivalDelay = null;
  let originalArrival = null;
  let departureDelay = null;
  
  // Calculate departure delay
  if (plannedDeparture) {
    departureDelay = Math.round((nextTrain.when - plannedDeparture) / 60000);
  }
  
  if (commute.legs.length > 1 && nextTrain.arr && selectLegDepartures) {
    // Get original metrics for comparison
    const originalMetrics = calculateJourneyMetrics ? calculateJourneyMetrics(commute, 0, now) : null;
    
    if (originalMetrics && originalMetrics.finalArr) {
      originalArrival = originalMetrics.finalArr;
    }
    
    // Find connecting departure after the new arrival at transfer
    const transferArrival = nextTrain.arr;
    const secondLeg = commute.legs[1];
    const connectingDeps = ScheduleService.upcomingDepartures(secondLeg.serviceId, transferArrival, { lookaheadDays: 1 });
    
    if (connectingDeps && connectingDeps.length > 0) {
      const connecting = connectingDeps[0];
      if (connecting.arr) {
        updatedArrival = connecting.arr;
        
        // Calculate ACTUAL arrival delay (may differ from departure delay due to transfer wait)
        if (originalArrival) {
          arrivalDelay = Math.round((updatedArrival - originalArrival) / 60000);
        }
      }
    }
  }
  
  // Build arrival explanation with BOTH departure and arrival delays when they differ
  if (updatedArrival && arrivalDelay !== null && originalArrival) {
    const originalArrivalStr = formatTime(originalArrival);
    const updatedArrivalStr = formatTime(updatedArrival);
    
    if (arrivalDelay > 0) {
      explanation += ` You'll arrive at **${updatedArrivalStr}** (originally **${originalArrivalStr}**)`;
      
      // Show both delays if they differ significantly
      if (departureDelay !== null && Math.abs(arrivalDelay - departureDelay) > 2) {
        explanation += `. Departure is **${departureDelay} min** late, but arrival is **${arrivalDelay} min** late due to transfer wait.`;
      } else {
        explanation += ` — **${arrivalDelay} minutes later** than planned.`;
      }
    } else if (arrivalDelay === 0) {
      explanation += ` You'll still arrive at your original time: **${updatedArrivalStr}**.`;
    } else {
      explanation += ` Surprisingly, you'll arrive at **${updatedArrivalStr}** (**${Math.abs(arrivalDelay)} minutes earlier** than the original **${originalArrivalStr}**).`;
    }
  } else if (updatedArrival && !originalArrival) {
    // We have updated arrival but no original to compare
    explanation += ` You'll arrive at **${formatTime(updatedArrival)}**.`;
  }
  
  const card = {
    type: 'missed-train',
    missedTime: plannedDeparture ? formatTime(plannedDeparture) : null,
    station: serviceInfo?.originName || leg.station,
    nextDepartAt: formatTime(nextTrain.when),
    headsign: nextTrain.headsign || null,
    operator: serviceInfo?.operatorName || null,
    departureDelay: departureDelay,
    originalArrival: originalArrival ? formatTime(originalArrival) : null,
    updatedArrival: updatedArrival ? formatTime(updatedArrival) : null,
    arrivalDelay: arrivalDelay,
    dataSource: getDataSourceLabel(commute, deps)
  };
  
  // Build correction suggestions for multi-leg
  const suggestions = [];
  if (commute.legs.length > 1) {
    // Offer correction options for other legs
    for (let i = 0; i < commute.legs.length; i++) {
      if (i !== legIndex) {
        const otherLegInfo = ScheduleService.describeService(commute.legs[i].serviceId);
        suggestions.push(`Actually, I missed my ${otherLegInfo?.operatorName || 'other train'}`);
      }
    }
  }
  suggestions.push("What time will I arrive?");
  suggestions.push("Can I make my connection?");
  
  return {
    text: explanation,
    card: card,
    suggestions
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
