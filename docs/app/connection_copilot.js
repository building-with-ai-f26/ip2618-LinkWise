/**
 * Connection Copilot — Conversational Assistant for LinkWise
 * 
 * Build 5 MVP: Deterministic intent parser that answers journey questions
 * using existing schedule calculations. NOT a generative AI system.
 * 
 * Supported question types:
 * - Transfer feasibility ("Can I make my connection?")
 * - Missed trains ("I missed my train")
 * - Next commute ("What's my next commute?")
 * - Arrival time ("What time will I arrive?")
 * - Transfer buffer ("How long do I have to transfer?")
 * - Platform information ("What track?")
 * - General help
 */

// ===========================================================================
// TIME UTILITIES
// ===========================================================================

/**
 * Check if today is a weekday (Mon-Fri). Product scope: the copilot's
 * automatic commute/leg inference only covers Monday-Friday journeys.
 */
function isWeekday(date) {
  const day = date.getDay();
  return day >= 1 && day <= 5; // 1=Monday, 5=Friday
}

/**
 * Calculate proximity score for a departure time relative to now.
 * Returns a score where lower = more likely to be the missed train.
 * Used only as a fallback when there is no explicit text match and no
 * confirmed boarding-progress signal to rely on.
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
// CONTEXT-AWARE COMMUTE & LEG RESOLUTION
//
// Design goal: the copilot must NEVER maintain its own separate notion of
// "which commute is relevant right now" — that would risk disagreeing with
// whatever the dashboard is showing. Commute selection always delegates to
// the SAME `suggestCommuteId(now)` function the dashboard itself uses (which
// is already the tested, authoritative weekday-recurrence + local-time
// engine via `commutePlan()`). This module only adds LEG-level inference
// (which leg of the chosen commute was most likely missed), which the
// dashboard does not need to do on its own.
// ===========================================================================

/**
 * Get the scheduled departure Date for one leg of a commute, using the exact
 * same functions the dashboard uses (commutePlan for leg 0, the shared
 * calculateJourneyMetrics for leg 1). Returns null if unavailable — never
 * invents a time.
 */
function getLegScheduledDeparture(commute, legIndex, now, deps) {
  const { commutePlan, calculateJourneyMetrics } = deps;
  if (legIndex === 0) {
    const plan = commutePlan ? commutePlan(commute, now) : null;
    return (plan && plan.feasible && plan.board) ? plan.board : null;
  }
  if (legIndex === 1 && calculateJourneyMetrics) {
    const metrics = calculateJourneyMetrics(commute, 0, now);
    return (metrics && metrics.secondDep) ? metrics.secondDep : null;
  }
  return null; // Only 2-leg journeys are supported today; be honest beyond that.
}

/**
 * Known colloquial aliases for operator names, so "I missed my light rail"
 * resolves to HBLR the same way "I missed my HBLR" does.
 */
const OPERATOR_ALIASES = {
  hblr: ['hblr', 'light rail', 'hudson-bergen', 'hudson bergen'],
  path: ['path']
};

/**
 * Check whether the user's raw text explicitly names exactly one leg's
 * operator (e.g. "I missed my PATH", "Actually, I missed my light rail").
 * Returns a legIndex only when the match is unambiguous (exactly one leg
 * matches); returns null otherwise so the caller falls back to inference.
 */
function matchExplicitLegFromText(commute, rawText, deps) {
  if (!rawText || !commute || !commute.legs || commute.legs.length < 2) return null;
  const { ScheduleService } = deps;
  const text = String(rawText).toLowerCase();
  
  const matchedLegs = [];
  for (let i = 0; i < commute.legs.length; i++) {
    const info = ScheduleService.describeService(commute.legs[i].serviceId);
    const operator = (info?.operatorName || '').toLowerCase();
    const aliases = OPERATOR_ALIASES[operator] || (operator ? [operator] : []);
    if (aliases.some(alias => alias && text.includes(alias))) {
      matchedLegs.push(i);
    }
  }
  
  const unique = [...new Set(matchedLegs)];
  return unique.length === 1 ? unique[0] : null; // ambiguous (0 or 2+ matches) -> no override
}

/**
 * Use confirmed boarding progress (the same `activeLegIndex`/`legBoarded`
 * session state the dashboard's "I'm on this train -> Next leg" button
 * writes) to infer which leg is most likely the one just missed. Only
 * applies when the commute in question IS the currently active commute,
 * since boarding progress has no meaning for a commute the rider isn't
 * actively running.
 */
function matchLegFromBoardingProgress(commute, deps) {
  const { activeCommuteId, activeLegIndex, legBoarded } = deps;
  if (activeCommuteId == null || commute.id !== activeCommuteId) return null;
  if (typeof activeLegIndex !== 'number' || !Array.isArray(legBoarded)) return null;
  if (activeLegIndex < 0 || activeLegIndex >= commute.legs.length) return null;
  
  // If the rider already confirmed boarding the leg currently in focus, the
  // train they're asking about missing is most likely the NEXT leg (the one
  // still ahead of them). If they haven't confirmed boarding yet, it's most
  // likely the leg currently in focus.
  const alreadyBoardedFocusLeg = !!legBoarded[activeLegIndex];
  if (alreadyBoardedFocusLeg) {
    const nextIndex = activeLegIndex + 1;
    return nextIndex < commute.legs.length ? nextIndex : null;
  }
  return activeLegIndex;
}

/**
 * Infer which leg of a multi-leg commute was most likely missed using pure
 * time-proximity, as a last-resort fallback when there is no explicit text
 * match and no confirmed boarding progress to rely on.
 * Returns { legIndex, confidence, departure } or null.
 */
function inferMissedLegByProximity(commute, now, deps) {
  if (!commute || !commute.legs || commute.legs.length === 0) return null;
  
  if (commute.legs.length === 1) {
    return {
      legIndex: 0,
      confidence: 'high',
      departure: getLegScheduledDeparture(commute, 0, now, deps),
      reason: 'single-leg'
    };
  }
  
  const candidates = [];
  for (let i = 0; i < commute.legs.length; i++) {
    const scheduledDep = getLegScheduledDeparture(commute, i, now, deps);
    if (scheduledDep) {
      candidates.push({ legIndex: i, departure: scheduledDep, proximityScore: calculateProximityScore(scheduledDep, now) });
    }
  }
  
  if (candidates.length === 0) return null;
  
  candidates.sort((a, b) => a.proximityScore - b.proximityScore);
  const best = candidates[0];
  const secondBest = candidates[1];
  
  let confidence = 'high';
  if (secondBest && Math.abs(best.proximityScore - secondBest.proximityScore) < 10) {
    confidence = 'low'; // Too close to call
  }
  
  return {
    legIndex: best.legIndex,
    confidence,
    departure: best.departure,
    reason: `proximity-${confidence}`,
    alternatives: candidates.slice(1)
  };
}

/**
 * Resolve which commute and leg the user is referring to for a missed-train
 * question. Commute selection always matches the dashboard (via
 * `suggestCommuteId`, unless an explicit active commute was already passed
 * in by the caller). Leg selection uses, in priority order:
 *   1. An explicit operator name in the user's text ("I missed my PATH").
 *   2. Confirmed boarding progress for the active commute.
 *   3. Time-proximity inference (fallback, may be low-confidence).
 * Returns { commute, legIndex, confidence, departure, reason, alternatives }
 * or null if no commute can be resolved at all.
 */
function resolveMissedTrainContext(now, deps, explicitCommute, rawText) {
  let commute = explicitCommute || null;
  
  if (!commute) {
    const { getSavedCommutes, suggestCommuteId } = deps;
    if (!getSavedCommutes || !suggestCommuteId) return null;
    const allCommutes = getSavedCommutes();
    if (!allCommutes || allCommutes.length === 0) return null;
    const id = suggestCommuteId(now);
    commute = allCommutes.find(c => c.id === id) || null;
  }
  
  if (!commute || !commute.legs || commute.legs.length === 0) return null;
  
  // Single-leg commutes are always unambiguous regardless of signal priority.
  if (commute.legs.length === 1) {
    return {
      commute,
      legIndex: 0,
      confidence: 'high',
      departure: getLegScheduledDeparture(commute, 0, now, deps),
      reason: 'single-leg'
    };
  }
  
  // Priority 1: explicit operator name in the user's text.
  const explicitLegIndex = matchExplicitLegFromText(commute, rawText, deps);
  if (explicitLegIndex !== null) {
    return {
      commute,
      legIndex: explicitLegIndex,
      confidence: 'high',
      departure: getLegScheduledDeparture(commute, explicitLegIndex, now, deps),
      reason: 'explicit-text-match'
    };
  }
  
  // Priority 2: confirmed boarding progress for the active commute.
  const progressLegIndex = matchLegFromBoardingProgress(commute, deps);
  if (progressLegIndex !== null) {
    return {
      commute,
      legIndex: progressLegIndex,
      confidence: 'high',
      departure: getLegScheduledDeparture(commute, progressLegIndex, now, deps),
      reason: 'boarding-progress'
    };
  }
  
  // Priority 3: time-proximity inference (fallback).
  const inference = inferMissedLegByProximity(commute, now, deps);
  if (!inference) return null;
  return {
    commute,
    legIndex: inference.legIndex,
    confidence: inference.confidence,
    departure: inference.departure,
    reason: inference.reason,
    alternatives: inference.alternatives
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
  
  // Missed train. Note: (my|the) is followed by an optional run of
  // descriptive words ([\w\s-]*) before the service keyword, so "I missed
  // my Hudson-Bergen Light Rail" matches the same way "I missed my light
  // rail" does -- the existing matchExplicitLegFromText()/OPERATOR_ALIASES
  // already recognize "hudson-bergen"/"hudson bergen" as HBLR once the
  // intent itself is correctly classified; this was the only broken stage.
  missed_train: [
    /i (missed|miss) (my|the) [\w\s-]*(train|light rail|path|hblr)/i,
    /(missed|miss) (my|the) [\w\s-]*(train|light rail|path|hblr)/i,
    // Correction phrasing that doesn't use "missed/miss" at all, e.g.
    // "No, I meant the light rail".
    /i meant (the |my )?[\w\s-]*(train|light rail|path|hblr)/i,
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
  
  // Next commute (Priority 5): "what's my next commute" -- distinct from
  // missed_train's "what's the next train/light rail", which asks about a
  // specific leg's departure, not which SAVED COMMUTE is relevant right now.
  next_commute: [
    /what('s| is) my next commute/i,
    /which commute (is|should)/i,
    /what commute (is|should)/i,
    /what('s| is) (coming up|next) (today|this week)?/i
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
 * @returns {{intent: string, confidence: number, rawText: string}}
 */
function parseIntent(input) {
  if (!input || typeof input !== 'string') {
    return { intent: 'unknown', confidence: 0, rawText: '' };
  }
  
  const normalized = input.trim().toLowerCase();
  
  // Try each intent's patterns
  for (const [intent, patterns] of Object.entries(INTENT_PATTERNS)) {
    for (const pattern of patterns) {
      if (pattern.test(normalized)) {
        return { intent, confidence: 0.9, rawText: normalized };
      }
    }
  }
  
  // No match
  return { intent: 'unknown', confidence: 0, rawText: normalized };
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
      // This intent can resolve commute from context, and can use the
      // rider's exact wording to resolve which leg ("I missed my PATH").
      return handleMissedTrain(commute, now, deps, parsed.rawText);
    
    case 'next_commute':
      // Reuses the SAME suggestCommuteId/commutePlan the dashboard uses --
      // no separate commute-selection logic. Works even with no explicit
      // active commute, and is not weekday-gated (a rider can ask this on
      // a weekend to learn about Monday's commute).
      return handleNextCommute(commute, now, deps);
    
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
 * Determine which leg index to use when asking the copilot about THIS
 * commute's current transfer/arrival status. Mirrors the dashboard exactly:
 * calculateJourneyMetrics() only ever produces a result for leg 0 -- the
 * dashboard itself (app.js renderCountdown) stops showing journey-summary
 * data once the rider has boarded past leg 0. The copilot must reflect the
 * SAME real progress instead of silently re-answering as if the rider
 * hasn't started yet (Priority 1/2: no hardcoded activeLegIndex=0).
 */
function resolveRealActiveLegIndex(commute, deps) {
  const { activeCommuteId, activeLegIndex } = deps;
  if (commute && activeCommuteId != null && commute.id === activeCommuteId && typeof activeLegIndex === 'number') {
    return activeLegIndex;
  }
  return 0;
}

/**
 * Honest message for when the rider has already boarded past leg 0: we
 * deliberately do NOT fall back to answering as if they hadn't started
 * (that was the root cause of the dashboard/copilot disagreement found in
 * the Build 5 audit) -- we say so plainly instead.
 */
function midJourneyUnavailableMessage() {
  return "You're already partway through this journey, so I can't recalculate the original connection from the start. Check the dashboard for your current leg's status.";
}

/**
 * Explain why calculateJourneyMetrics(commute, 0, now) found no first-leg
 * departure at all. Shared by every handler that needs this exact
 * reasoning, instead of re-deriving it independently in each one
 * (duplicated-logic finding from the Build 5 audit).
 */
function describeNoFirstLegData(commute, deps, now) {
  const { legStatus, ScheduleService } = deps;
  const leg0 = commute.legs && commute.legs[0];
  const leg0Status = leg0 && legStatus ? legStatus(leg0, now) : 'UNKNOWN';
  const leg0Name = leg0 ? (ScheduleService.describeService(leg0.serviceId)?.operatorName || 'the first leg') : 'this commute';
  if (leg0Status === 'UNAVAILABLE') return `${leg0Name}'s schedule is currently UNAVAILABLE`;
  if (leg0Status === 'MOCK') return `${leg0Name} uses illustrative MOCK data and has no further scheduled departures in range`;
  return `I don't have a first-leg departure for this commute right now`;
}

/**
 * Handle "what's my next commute" questions (Priority 5). Reuses the
 * dashboard's own suggestCommuteId()/commutePlan() -- no separate
 * commute-selection algorithm is introduced.
 */
function handleNextCommute(commute, now, deps) {
  const { getSavedCommutes, suggestCommuteId, commutePlan } = deps;
  
  if (!getSavedCommutes || !suggestCommuteId || !commutePlan) {
    return {
      text: "I can't look up your saved commutes right now.",
      card: null,
      suggestions: []
    };
  }
  
  const allCommutes = getSavedCommutes() || [];
  if (allCommutes.length === 0) {
    return {
      text: "I don't see any saved commutes yet. Create one to get started.",
      card: null,
      suggestions: []
    };
  }
  
  const pickedId = suggestCommuteId(now);
  const picked = allCommutes.find(c => c.id === pickedId);
  if (!picked) {
    return {
      text: "I don't see an eligible upcoming commute in your saved list right now.",
      card: null,
      suggestions: ["Help"]
    };
  }
  
  const plan = commutePlan(picked, now);
  if (!plan || !plan.feasible) {
    return {
      text: `Your most relevant saved commute is **${picked.name}**, but I don't see an eligible upcoming departure for it right now${plan && plan.reason ? ` (${plan.reason})` : ''}.`,
      card: null,
      suggestions: ["Help"]
    };
  }
  
  const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const dayLabel = plan.isToday ? 'today' : `on ${dayNames[plan.date.getDay()]}`;
  const boardTime = formatTime(plan.board);
  
  const card = {
    type: 'next-commute',
    name: picked.name,
    boardAt: boardTime,
    dayLabel: plan.isToday ? 'Today' : dayNames[plan.date.getDay()],
    dataSource: getDataSourceLabel(picked, deps, [0])
  };
  
  return {
    text: `Your next commute is **${picked.name}**, boarding **${boardTime}** ${dayLabel}.`,
    card: card,
    suggestions: ["Can I make my connection?", "What time will I arrive?"]
  };
}

/**
 * Handle transfer feasibility questions
 */
function handleTransferFeasibility(commute, now, deps) {
  const { calculateJourneyMetrics } = deps;
  
  // Priority 1/2: use the rider's REAL current leg, never a hardcoded 0.
  const realActiveLegIndex = resolveRealActiveLegIndex(commute, deps);
  if (realActiveLegIndex > 0) {
    return {
      text: midJourneyUnavailableMessage(),
      card: null,
      suggestions: ["What time will I arrive?", "Help"]
    };
  }
  
  const metrics = calculateJourneyMetrics(commute, realActiveLegIndex, now);
  
  if (!metrics) {
    return {
      text: `I can't calculate transfer timing because ${describeNoFirstLegData(commute, deps, now)}.`,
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
  
  // Check transfer timing. Use == null (not falsy) so an exact 0-minute
  // transfer isn't mistaken for missing data.
  if (metrics.transferMin == null || !metrics.transferStation) {
    return {
      text: describeMissingTransferData(commute, metrics, deps),
      card: null,
      suggestions: ["What time will I arrive?", "Help"]
    };
  }
  
  const transferMin = metrics.transferMin;
  const station = metrics.transferStation;
  
  // Reuse the SAME comfortable/tight classification calculateJourneyMetrics()
  // already computed (the dashboard reads these exact booleans) — never
  // re-derive thresholds independently, so the two can never disagree.
  let feasibility, explanation;
  
  if (metrics.comfortable) {
    feasibility = "Yes, comfortable";
    explanation = `You have **${transferMin} minutes** to transfer at **${station}**. That's a comfortable connection with time to spare.`;
  } else if (metrics.tight) {
    feasibility = "Yes, but tight";
    explanation = `You have **${transferMin} minutes** to transfer at **${station}**. That's tight but feasible if you're familiar with the station.`;
  } else if (transferMin >= 0) {
    feasibility = "Very tight";
    explanation = `You have only **${transferMin} minutes** to transfer at **${station}**. That's very tight — below the recommended minimum, you'd need to rush and know exactly where to go.`;
  } else {
    feasibility = "Not feasible";
    explanation = `The timing shows **${Math.abs(transferMin)} minutes late** for your connection at **${station}**. This connection isn't feasible with the current schedule.`;
  }
  
  // Build connection card. dataSource reflects BOTH legs involved in this
  // transfer (Priority 4: the label must correspond to the leg(s) actually
  // being discussed, not always leg 0).
  const card = {
    type: 'transfer',
    station: station,
    arriveAt: metrics.firstArr ? formatTime(metrics.firstArr) : null,
    departAt: metrics.secondDep ? formatTime(metrics.secondDep) : null,
    transferMin: transferMin,
    feasibility: feasibility,
    dataSource: getDataSourceLabel(commute, deps, [0, 1])
  };
  
  return {
    text: explanation,
    card: card,
    suggestions: ["What time will I arrive?", "I missed my train"]
  };
}

/**
 * Handle missed train questions with context-aware inference.
 * @param {object|null} commute - Explicitly active commute, or null to
 *   auto-resolve the same commute the dashboard would show right now.
 * @param {Date} now
 * @param {object} deps
 * @param {string} [rawText] - The rider's original message text, used to
 *   detect explicit leg references ("I missed my PATH") and corrections
 *   ("Actually, I missed my PATH").
 */
function handleMissedTrain(commute, now, deps, rawText) {
  const { ScheduleService, calculateJourneyMetrics, getSavedCommutes } = deps;
  
  // Product scope: automatic inference covers Monday-Friday journeys only.
  // (Previously saved/viewable weekend commutes are unaffected — this gate
  // only limits the copilot's automatic inference, not commute storage.)
  if (!isWeekday(now)) {
    return {
      text: "Automatic commute assistance currently supports Monday–Friday journeys.",
      card: null,
      suggestions: ["Help"]
    };
  }
  
  const resolvedContext = resolveMissedTrainContext(now, deps, commute, rawText);
  
  if (!resolvedContext) {
    const allCommutes = getSavedCommutes ? getSavedCommutes() : [];
    if (!allCommutes || allCommutes.length === 0) {
      return {
        text: "I don't see any saved commutes. Create a commute first so I can help you with alternatives.",
        card: null,
        suggestions: []
      };
    }
    // Commutes exist, but none has a leg with a resolvable schedule right now.
    return {
      text: "I can't find schedule data for your saved commute's legs right now, so I can't work out what you missed. Try selecting a specific commute first.",
      card: null,
      suggestions: ["Help"]
    };
  }
  
  commute = resolvedContext.commute;
  const { legIndex, confidence, reason, alternatives } = resolvedContext;
  
  // If confidence is low and there are clear alternatives, ask one focused
  // clarification instead of guessing.
  if (confidence === 'low' && alternatives && alternatives.length > 0 && commute.legs.length > 1) {
    const originalMetrics = calculateJourneyMetrics ? calculateJourneyMetrics(commute, 0, now) : null;
    const options = [];
    
    for (let i = 0; i < commute.legs.length; i++) {
      const legInfo = ScheduleService.describeService(commute.legs[i].serviceId);
      let legTime = '';
      if (i === 0 && originalMetrics?.firstDep) {
        legTime = formatTime(originalMetrics.firstDep);
      } else if (i === 1 && originalMetrics?.secondDep) {
        legTime = formatTime(originalMetrics.secondDep);
      }
      
      const optionText = `${legInfo?.operatorName || 'train'} from ${legInfo?.originName || 'this leg'}${legTime ? ', ' + legTime : ''}`;
      options.push({
        text: optionText,
        suggestion: `I missed my ${legInfo?.operatorName || 'train from ' + (legInfo?.originName || 'this leg')}`
      });
    }
    
    const optionsText = options.map(o => `• **${o.text}**`).join('\n');
    const suggestions = options.map(o => o.suggestion);
    
    return {
      text: `I see multiple possible trains around this time. Which one did you miss?\n\n${optionsText}`,
      card: null,
      suggestions
    };
  }
  
  // High confidence (or single-leg): proceed with the resolved leg.
  const leg = commute.legs[legIndex];
  const serviceId = leg.serviceId;
  const plannedDeparture = resolvedContext.departure;
  
  // Priority 4: fail honestly if we don't even recognize this leg's service,
  // instead of falling through to a nonexistent `leg.station` field (the
  // real persisted commute schema never has one -- only {serviceId,
  // preferredTime}) and silently rendering "undefined".
  const resolvedServiceInfo = ScheduleService.describeService(serviceId);
  if (!resolvedServiceInfo) {
    return {
      text: "I don't recognize this leg's service, so I can't look up its schedule.",
      card: null,
      suggestions: ["Help"]
    };
  }
  
  // Phrase the lead-in according to how certain we actually are: an explicit
  // mention or confirmed boarding progress is stated directly; a pure
  // time-proximity guess is flagged as an assumption the rider can correct.
  let assumptionPrefix = '';
  if (commute.legs.length > 1) {
    const timeStr = plannedDeparture ? formatTime(plannedDeparture) : '';
    const legLabel = `**${timeStr}** ${resolvedServiceInfo.operatorName || 'train'} from **${resolvedServiceInfo.originName || 'this leg'}**`;
    if (reason === 'explicit-text-match' || reason === 'boarding-progress') {
      assumptionPrefix = `Got it — your ${legLabel}. `;
    } else {
      assumptionPrefix = `Assuming you missed your ${legLabel}. `;
    }
  }
  
  // If we don't have a planned departure, use current time as fallback
  const searchAfter = plannedDeparture || now;
  
  // Get next departures AFTER the planned/missed departure
  const departures = ScheduleService.upcomingDepartures(serviceId, searchAfter, { lookaheadDays: 2 });
  
  if (!departures || departures.length === 0) {
    const status = getDataSourceLabel(commute, deps, [legIndex]);
    const opName = resolvedServiceInfo.operatorName || 'this route';
    let reasonText;
    if (status === 'UNAVAILABLE') {
      reasonText = `the ${opName} schedule is currently UNAVAILABLE`;
    } else if (status === 'MOCK') {
      reasonText = `${opName} uses illustrative MOCK data with a fixed, limited set of departures and none remain after the missed one`;
    } else {
      reasonText = `there are no further ${opName} departures in the schedule window`;
    }
    return {
      text: `I can't find an alternative because ${reasonText}.`,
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
  
  const serviceInfo = resolvedServiceInfo;
  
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
      explanation = `You missed the **${missedTime}** ${serviceInfo.operatorName || 'train'} from **${serviceInfo.originName || 'this leg'}**. The next departure is at **${nextTime}**`;
    }
    if (nextTrain.headsign) {
      explanation += ` toward ${nextTrain.headsign}`;
    }
    explanation += ` (**${delayMin} minutes later** than planned).`;
  } else {
    // Fallback if we couldn't get planned departure
    const minUntil = Math.round((nextTrain.when - now) / 60000);
    explanation = minUntil > 0
      ? `The next ${serviceInfo.operatorName || 'train'} from **${serviceInfo.originName || 'this leg'}** departs in **${minUntil} minutes** at **${formatTime(nextTrain.when)}**`
      : `The next ${serviceInfo.operatorName || 'train'} from **${serviceInfo.originName || 'this leg'}** departs at **${formatTime(nextTrain.when)}**`;
    
    if (nextTrain.headsign) {
      explanation += ` toward ${nextTrain.headsign}`;
    }
    explanation += '.';
  }
  
  // Recompute the downstream journey using the ACTUAL resolved leg, not a
  // hardcoded assumption that leg 0 was missed (Priority 1 fix -- this was
  // the root cause of the "93-minute arrival delay for a 13-minute-late
  // train" defect found in the Build 5 audit, where a missed CONNECTING
  // leg incorrectly searched commute.legs[1] again from its own arrival).
  let updatedArrival = null;
  let arrivalDelay = null;
  let originalArrival = null;
  let departureDelay = null;
  let downstreamDataNote = null;
  
  // Departure delay and arrival delay are calculated INDEPENDENTLY --
  // never assume they're the same number.
  if (plannedDeparture) {
    departureDelay = Math.round((nextTrain.when - plannedDeparture) / 60000);
  }
  
  // "Originally planned" always means the full journey as planned from the
  // very start (leg 0), regardless of which leg was actually missed -- this
  // is a deliberate, different concept from "the rider's real current leg"
  // used elsewhere, so this intentionally stays calculateJourneyMetrics(c, 0, now).
  const originalMetrics = calculateJourneyMetrics ? calculateJourneyMetrics(commute, 0, now) : null;
  if (originalMetrics && originalMetrics.finalArr) {
    originalArrival = originalMetrics.finalArr;
  }
  
  const nextLegIndex = legIndex + 1;
  if (nextLegIndex < commute.legs.length) {
    // There IS a downstream leg after the one just found -- recompute the
    // connection using THAT leg (legIndex + 1), never a hardcoded legs[1].
    if (nextTrain.arr) {
      const downstreamLeg = commute.legs[nextLegIndex];
      // Use onwardDepartures (transfer-aware, enforces the real minimum
      // transfer buffer), NOT plain upcomingDepartures anchored exactly at
      // the arrival instant -- found via real-schedule GATE 1 validation:
      // a PATH train arriving Hoboken at 5:27 PM and an HBLR ALSO departing
      // Hoboken at 5:27 PM is a zero-minute transfer, not a real, makeable
      // connection. onwardDepartures defaults to the same
      // MIN_TRANSFER_BUFFER_MIN already enforced everywhere else in the
      // app (e.g. calculateJourneyMetrics), so this can never again
      // "reuse a connection that departs too early."
      const connectingDeps = ScheduleService.onwardDepartures(downstreamLeg.serviceId, nextTrain.arr, { lookaheadDays: 1 });
      if (connectingDeps && connectingDeps.length > 0) {
        const connecting = connectingDeps[0];
        if (connecting.arr) {
          updatedArrival = connecting.arr;
          if (originalArrival) {
            arrivalDelay = Math.round((updatedArrival - originalArrival) / 60000);
          }
        }
      }
    } else {
      // The found leg has no modeled arrival time (MOCK) -- honestly say so
      // instead of silently omitting the downstream recompute.
      const legStatusNow = getDataSourceLabel(commute, deps, [legIndex]);
      if (legStatusNow === 'MOCK') {
        downstreamDataNote = `I can't recompute your downstream connection because ${serviceInfo.operatorName || 'this leg'} uses illustrative MOCK data, which has no modeled arrival time.`;
      }
    }
  } else if (nextTrain.arr) {
    // legIndex IS the last leg -- the next train's own arrival IS the new
    // final arrival. There is no further leg to search.
    updatedArrival = nextTrain.arr;
    if (originalArrival) {
      arrivalDelay = Math.round((updatedArrival - originalArrival) / 60000);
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
  } else if (downstreamDataNote) {
    // Priority 3: explain the permanent MOCK limitation rather than silently
    // omitting the downstream arrival.
    explanation += ` ${downstreamDataNote}`;
  }
  
  const card = {
    type: 'missed-train',
    missedTime: plannedDeparture ? formatTime(plannedDeparture) : null,
    station: serviceInfo.originName || 'this leg',
    nextDepartAt: formatTime(nextTrain.when),
    headsign: nextTrain.headsign || null,
    operator: serviceInfo.operatorName || null,
    departureDelay: departureDelay,
    originalArrival: originalArrival ? formatTime(originalArrival) : null,
    updatedArrival: updatedArrival ? formatTime(updatedArrival) : null,
    arrivalDelay: arrivalDelay,
    // Priority 4: dataSource reflects the ACTUAL leg being discussed.
    dataSource: getDataSourceLabel(commute, deps, [legIndex])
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
  const { calculateJourneyMetrics, ScheduleService, legStatus } = deps;
  
  // Priority 1/2: use the rider's REAL current leg, never a hardcoded 0.
  const realActiveLegIndex = resolveRealActiveLegIndex(commute, deps);
  if (realActiveLegIndex > 0) {
    return {
      text: midJourneyUnavailableMessage(),
      card: null,
      suggestions: ["Help"]
    };
  }
  
  const metrics = calculateJourneyMetrics(commute, realActiveLegIndex, now);
  
  if (!metrics || !metrics.finalArr) {
    let reasonText;
    if (!metrics) {
      reasonText = describeNoFirstLegData(commute, deps, now);
    } else if (commute.legs.length > 1 && !metrics.secondDep) {
      const leg1 = commute.legs[1];
      const leg1Status = leg1 && legStatus ? legStatus(leg1, now) : 'UNKNOWN';
      const leg1Name = leg1 ? (ScheduleService.describeService(leg1.serviceId)?.operatorName || 'the second leg') : 'the second leg';
      if (leg1Status === 'MOCK') {
        reasonText = `${leg1Name} uses illustrative MOCK data, which doesn't include arrival times, so I can't compute a final arrival for this journey. This isn't a temporary gap — MOCK legs never have this information`;
      } else {
        reasonText = leg1Status === 'UNAVAILABLE'
          ? `${leg1Name}'s schedule is currently UNAVAILABLE, so I can't compute a final arrival`
          : `I don't have a connecting ${leg1Name} departure yet, so I can't compute a final arrival`;
      }
    } else {
      reasonText = "I don't have a final arrival time for this journey yet";
    }
    return {
      text: `${reasonText}.`,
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
  
  // Part 1 Validation 2: never describe a station arrival as if it were
  // arrival at the rider's actual destination (office/classroom/etc.)
  // unless a validated, user-provided walking estimate was included.
  const arrivalPhrase = metrics.arrivalIsStationOnly
    ? `You'll arrive at the station at **${arrivalTime}**`
    : `You'll arrive at **${arrivalTime}**`;
  const explanation = `${arrivalPhrase}. Total journey time: **${durationText}**.`;
  
  // dataSource reflects ALL legs that contributed to this final arrival
  // (Priority 4), not just leg 0.
  const allLegIndices = commute.legs.map((_, i) => i);
  const card = {
    type: 'arrival',
    arriveAt: arrivalTime,
    stationOnly: !!metrics.arrivalIsStationOnly,
    totalMin: totalMin,
    departAt: metrics.firstDep ? formatTime(metrics.firstDep) : null,
    dataSource: getDataSourceLabel(commute, deps, allLegIndices)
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
  
  // Priority 1/2: use the rider's REAL current leg, never a hardcoded 0.
  const realActiveLegIndex = resolveRealActiveLegIndex(commute, deps);
  if (realActiveLegIndex > 0) {
    return {
      text: midJourneyUnavailableMessage(),
      card: null,
      suggestions: ["What time will I arrive?", "Help"]
    };
  }
  
  const metrics = calculateJourneyMetrics(commute, realActiveLegIndex, now);
  
  if (!metrics) {
    return {
      text: `I can't calculate transfer timing because ${describeNoFirstLegData(commute, deps, now)}.`,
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
  
  if (metrics.transferMin == null || !metrics.transferStation) {
    return {
      text: describeMissingTransferData(commute, metrics, deps),
      card: null,
      suggestions: ["Help"]
    };
  }
  
  const transferMin = metrics.transferMin;
  const station = metrics.transferStation;
  
  const explanation = `You have **${transferMin} minutes** to transfer at **${station}** between your arriving and departing trains.`;
  
  // Reuse the SAME comfortable/tight flags the dashboard reads, instead of
  // re-deriving thresholds independently.
  const feasibility = metrics.comfortable ? "Comfortable" : (metrics.tight ? "Tight" : (transferMin >= 0 ? "Very tight" : "Not feasible"));
  
  const card = {
    type: 'transfer',
    station: station,
    arriveAt: metrics.firstArr ? formatTime(metrics.firstArr) : null,
    departAt: metrics.secondDep ? formatTime(metrics.secondDep) : null,
    transferMin: transferMin,
    feasibility: feasibility,
    dataSource: getDataSourceLabel(commute, deps, [0, 1])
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
 * Relative data-quality ranking, worst to best. Used to pick the single
 * most conservative/least-certain status when a response involves more
 * than one leg, so a badge never overstates data quality for the leg(s)
 * actually being discussed (Priority 4).
 */
const STATUS_QUALITY_RANK = { 'UNAVAILABLE': 0, 'MOCK': 1, 'LOADING': 2, 'DEMO': 3, 'SCHEDULED': 4, 'LIVE': 5 };
function worstStatus(statuses) {
  let worst = null, worstRank = Infinity;
  for (const s of statuses) {
    const rank = Object.prototype.hasOwnProperty.call(STATUS_QUALITY_RANK, s) ? STATUS_QUALITY_RANK[s] : -1;
    if (rank < worstRank) { worstRank = rank; worst = s; }
  }
  return worst || 'UNKNOWN';
}

/**
 * Get the data source label for a commute, reflecting the SPECIFIC leg(s)
 * a response is actually about -- not always leg 0 (Priority 4 fix for the
 * Build 5 audit finding that a card about leg 1 could show leg 0's status).
 * @param {object} commute
 * @param {object} deps
 * @param {number[]} [legIndices] - which leg(s) this response concerns.
 *   Defaults to [0] for backward compatibility / commute-level contexts.
 */
function getDataSourceLabel(commute, deps, legIndices) {
  if (!commute || !commute.legs || !commute.legs.length) return 'UNKNOWN';
  
  const { legStatus } = deps;
  const indices = Array.isArray(legIndices) && legIndices.length ? legIndices : [0];
  const now = new Date();
  const statuses = indices
    .map(i => commute.legs[i])
    .filter(Boolean)
    .map(leg => legStatus(leg, now));
  
  if (!statuses.length) return 'UNKNOWN';
  return worstStatus(statuses); // Returns LIVE, DEMO, SCHEDULED, MOCK, LOADING, or UNAVAILABLE
}

/**
 * Explain specifically which part of a two-leg journey's transfer timing is
 * missing, instead of a generic "can't calculate" message. Never invents a
 * number — only names which leg's status/data is the reason, and
 * distinguishes a PERMANENT structural limitation (MOCK data has no
 * modeled arrival times, ever) from a TRANSIENT one (UNAVAILABLE / simply
 * not found yet) so the wording never implies the app is "just waiting for
 * an update" when the real reason is that the data was never modeled
 * (Priority 3).
 */
function describeMissingTransferData(commute, metrics, deps) {
  const { legStatus, ScheduleService } = deps;
  const now = new Date();
  const leg0 = commute.legs[0], leg1 = commute.legs[1];
  const leg0Status = legStatus ? legStatus(leg0, now) : 'UNKNOWN';
  const leg1Status = leg1 && legStatus ? legStatus(leg1, now) : 'UNKNOWN';
  const leg1Name = leg1 ? (ScheduleService.describeService(leg1.serviceId)?.operatorName || 'the second leg') : 'the second leg';
  const leg0Name = ScheduleService.describeService(leg0.serviceId)?.operatorName || 'the first leg';
  
  if (!metrics || !metrics.firstArr) {
    if (leg0Status === 'MOCK') {
      return `${leg0Name} uses illustrative MOCK data, which doesn't include arrival times, so I can't calculate a transfer at the destination station. This isn't a temporary gap — MOCK legs never have this information.`;
    }
    return leg0Status === 'UNAVAILABLE'
      ? `${leg0Name}'s schedule is currently UNAVAILABLE, so I don't have an arrival time at the transfer station.`
      : `I don't have an arrival time for ${leg0Name} at the transfer station yet.`;
  }
  if (!metrics.secondDep) {
    if (leg1Status === 'MOCK') {
      return `${leg1Name} uses illustrative MOCK data, so I can't find a connecting departure with the detail needed here. This isn't a temporary gap.`;
    }
    return leg1Status === 'UNAVAILABLE'
      ? `${leg1Name}'s schedule is currently UNAVAILABLE, so I can't find a connecting departure.`
      : `I don't have a connecting ${leg1Name} departure time yet.`;
  }
  return "I don't have complete transfer timing for this journey yet.";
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
