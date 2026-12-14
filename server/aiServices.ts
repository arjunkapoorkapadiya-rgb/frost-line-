import { GoogleGenAI, Modality, ThinkingLevel } from '@google/genai';
import {
  matchEmergencyResources,
  type EmergencyResource,
  type IncidentRecord,
  type IncidentSeverity,
  type PlowCorridor,
  type UserRole,
  type WeatherSnapshot,
} from '../src/utils/frostguardLogic.ts';
import {
  ALLOWED_AUDIO_MIME_TYPES,
  ALLOWED_DOCUMENT_MIME_TYPES,
  estimateBase64ByteLength,
  logStructured,
} from './security.ts';

const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_AUDIO_BYTES = 8 * 1024 * 1024; // 8 MB
const AI_REQUEST_TIMEOUT_MS = 20000;

export function getConfiguredGeminiApiKey(): string | null {
  const raw = process.env.GEMINI_API_KEY;
  if (!raw) return null;
  const trimmed = raw.trim();
  if (trimmed.length <= 10 || trimmed === 'MY_GEMINI_API_KEY') return null;
  return trimmed;
}

let cachedDefaultClient: { key: string; client: GoogleGenAI } | null = null;
let cachedV1BetaClient: { key: string; client: GoogleGenAI } | null = null;

export function getDefaultAiClient(apiKey: string): GoogleGenAI {
  if (!cachedDefaultClient || cachedDefaultClient.key !== apiKey) {
    cachedDefaultClient = {
      key: apiKey,
      client: new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      }),
    };
  }
  return cachedDefaultClient.client;
}

export function getV1BetaAiClient(apiKey: string): GoogleGenAI {
  if (!cachedV1BetaClient || cachedV1BetaClient.key !== apiKey) {
    cachedV1BetaClient = {
      key: apiKey,
      client: new GoogleGenAI({
        apiKey,
        apiVersion: 'v1beta',
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      }),
    };
  }
  return cachedV1BetaClient.client;
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${timeoutMs}ms`));
    }, timeoutMs);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function buildDeterministicProtocolAdvisory(
  prompt: string,
  role: UserRole,
  incidents: IncidentRecord[],
  resources: EmergencyResource[],
  weather: WeatherSnapshot | null
): string {
  const lower = prompt.toLowerCase();
  const realActive = incidents.filter((i) => i.status !== 'Resolved' && i.dataOrigin !== 'Simulated Demo');
  const demoActive = incidents.filter((i) => i.status !== 'Resolved' && i.dataOrigin === 'Simulated Demo');

  const weatherLine =
    weather && weather.provenance === 'LIVE'
      ? `Latest LIVE Open-Meteo reading (${weather.locationLabel}, ${weather.fetchedAt}): ${weather.temperatureF}°F, wind ${weather.windSpeedMph} mph.`
      : 'Live weather telemetry is not currently cached for this prompt.';

  if (lower.includes('power') || lower.includes('heat') || lower.includes('outage')) {
    return (
      `### Deterministic Winter Power & Heating Outage Protocol (Offline / Fallback Mode)\n` +
      `- **Data Provenance:** Rule-based safety protocol (Live Gemini model unavailable). ${weatherLine}\n` +
      `- **Carbon Monoxide Safety:** Operate portable generators strictly outdoors at least 20 feet from doors, windows, and vents; never run gas ovens, camp stoves, or grills indoors.\n` +
      `- **Thermal Conservation:** Consolidate into one interior room, close doors to unused rooms, insulate windows with blankets, and monitor vulnerable occupants closely.\n` +
      `- **Pipe Protection:** Open exterior-wall cabinet doors and let faucets trickle slowly if indoor temperatures drop toward freezing.\n` +
      `- **Safety Boundary:** For any immediate life-safety danger or CO alarm, contact local emergency services directly.`
    );
  }

  if (lower.includes('stranded') || lower.includes('vehicle') || lower.includes('car') || lower.includes('road')) {
    return (
      `### Deterministic Stranded Motorist Safety Protocol (Offline / Fallback Mode)\n` +
      `- **Data Provenance:** Rule-based safety protocol (Live Gemini model unavailable). ${weatherLine}\n` +
      `- **Stay With Your Vehicle:** Remain inside the vehicle unless shelter is clearly visible within a short distance; display bright cloth or hazard lights.\n` +
      `- **Tailpipe & CO Safety:** Before EVERY engine cycle, verify the exhaust tailpipe is completely clear of drifted snow and crack a downwind window slightly.\n` +
      `- **Conserve Fuel & Heat:** Run the heater briefly (~10 min/hr) only while tailpipe is clear; huddle under dry blankets and layers.\n` +
      `- **Safety Boundary:** Contact local emergency services directly if in immediate danger.`
    );
  }

  return (
    `### Deterministic Winter Operations Summary (Role: ${role} · Fallback Mode)\n` +
    `- **Data Provenance:** Deterministic rule-based summary (Live Gemini model unavailable). ${weatherLine}\n` +
    `- **Operational Incidents:** ${realActive.length} active user-submitted/verified incident(s) and ${demoActive.length} simulated demonstration scenario(s).\n` +
    `- **Published Sample Facilities:** ${resources.length} shelter/warming facilities listed (confirm live openings directly by phone).\n` +
    `- **Safety Boundary:** FrostAI is informational decision support only and cannot dispatch emergency services.`
  );
}

export async function runFrostAiAdvisory(params: {
  prompt: string;
  role: UserRole;
  modelTier: 'gemini-4-hydrogen' | 'gemini-3.5-flash-lite';
  groundingMode: 'none' | 'googleSearch' | 'googleMaps';
  lat: number;
  lng: number;
  history: Array<{ role: 'user' | 'model'; text: string }>;
  incidents: IncidentRecord[];
  corridors: PlowCorridor[];
  resources: EmergencyResource[];
  weather: WeatherSnapshot | null;
}): Promise<{
  reply: string;
  engine: string;
  modelUsed: string;
  isLiveGemini: boolean;
  provenance: 'LIVE' | 'ESTIMATED';
  unavailableReason?: string;
  groundingLinks: Array<{ title: string; uri: string; sourceType: 'web' | 'maps'; snippet?: string }>;
}> {
  const apiKey = getConfiguredGeminiApiKey();
  if (!apiKey) {
    return {
      reply: buildDeterministicProtocolAdvisory(
        params.prompt,
        params.role,
        params.incidents,
        params.resources,
        params.weather
      ),
      engine: 'Deterministic Winter Protocol Fallback (GEMINI_API_KEY Not Configured)',
      modelUsed: 'deterministic-fallback',
      isLiveGemini: false,
      provenance: 'ESTIMATED',
      unavailableReason: 'GEMINI_API_KEY is not configured on the server.',
      groundingLinks: [],
    };
  }

  try {
    const ai = getDefaultAiClient(apiKey);

    const userIncidents = params.incidents.filter(
      (i) => i.status !== 'Resolved' && i.dataOrigin !== 'Simulated Demo'
    );
    const demoIncidents = params.incidents.filter(
      (i) => i.status !== 'Resolved' && i.dataOrigin === 'Simulated Demo'
    );

    const weatherContext =
      params.weather && params.weather.provenance === 'LIVE'
        ? `LIVE Weather (${params.weather.sourceLabel}, fetched ${params.weather.fetchedAt}): ${params.weather.temperatureF}°F (feels like ${params.weather.apparentTemperatureF}°F), Wind ${params.weather.windSpeedMph} mph, ${params.weather.conditionText}.`
        : 'LIVE Weather: Not currently cached.';

    const realIncidentContext =
      userIncidents.length > 0
        ? userIncidents
            .slice(0, 10)
            .map(
              (i) =>
                `${i.id} [${i.provenance || i.dataOrigin}, ${i.severity}, ${i.verified ? 'VERIFIED' : 'UNVERIFIED'}, ${i.status}]: ${i.title} at ${i.locationName}`
            )
            .join('\n')
        : 'None currently active.';

    const demoIncidentContext = demoIncidents
      .slice(0, 6)
      .map(
        (i) =>
          `${i.id} [SIMULATED DEMO, ${i.severity}, ${i.status}]: ${i.title} at ${i.locationName}`
      )
      .join('\n');

    const shelterContext = params.resources
      .map(
        (r) =>
          `${r.name} (${r.address}) [SIMULATED SAMPLE CAPACITY: ${Math.max(
            0,
            r.capacityMax - r.capacityCurrent
          )}/${r.capacityMax} published slots — must confirm live openings]`
      )
      .join('\n');

    const systemInstruction = `You are FrostAI, the winter emergency preparedness and decision-support assistant inside Frostline.
Current User Role: ${params.role}
${weatherContext}

ACTIVE USER-SUBMITTED / VERIFIED INCIDENTS:
${realIncidentContext}

SIMULATED DEMONSTRATION SCENARIOS (Explicitly synthetic — NEVER claim these are real-world emergencies):
${demoIncidentContext}

PUBLISHED SAMPLE SHELTERS (Explicitly synthetic sample capacities — NEVER guarantee live open beds):
${shelterContext}

STRICT ENGINEERING & SAFETY RULES:
1. You are decision-support only — NOT an emergency dispatcher, physician, or official government authority.
2. Always distinguish between LIVE external weather, USER-REPORTED incidents, and SIMULATED demonstration scenarios.
3. Never claim a shelter has confirmed open beds without advising the user to verify directly.
4. For any immediate life-safety danger, medical emergency, or carbon monoxide alarm, instruct the user to contact local emergency services directly.
5. Never invent phone numbers or claim responders have been dispatched.
6. Keep guidance clear, factual, and concise (under 220 words) using clean bullet points.`;

    const contents = [
      ...params.history
        .filter((h) => h && typeof h.text === 'string' && h.text.trim().length > 0)
        .slice(-6)
        .map((h) => ({
          role: h.role === 'model' ? 'model' : 'user',
          parts: [{ text: h.text }],
        })),
      { role: 'user', parts: [{ text: params.prompt }] },
    ];

    const effectiveModel =
      params.groundingMode === 'googleMaps' ? 'gemini-4-hydrogen' : params.modelTier;

    const config: Record<string, unknown> = {
      systemInstruction,
      thinkingConfig: {
        thinkingLevel:
          effectiveModel === 'gemini-3.5-flash-lite' ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW,
      },
    };

    if (params.groundingMode === 'googleSearch') {
      config.tools = [{ googleSearch: {} }];
    } else if (params.groundingMode === 'googleMaps') {
      config.tools = [{ googleMaps: {} }];
      config.toolConfig = {
        retrievalConfig: {
          latLng: { latitude: params.lat, longitude: params.lng },
        },
      };
    }

    const response = await withTimeout(
      ai.models.generateContent({
        model: effectiveModel,
        contents,
        config,
      }),
      AI_REQUEST_TIMEOUT_MS,
      'FrostAI generateContent'
    );

    const groundingLinks: Array<{
      title: string;
      uri: string;
      sourceType: 'web' | 'maps';
      snippet?: string;
    }> = [];

    const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
    for (const chunk of chunks as Array<{
      web?: { uri?: string; title?: string };
      maps?: {
        uri?: string;
        title?: string;
        placeAnswerSources?: { reviewSnippets?: Array<{ text?: string }> };
      };
    }>) {
      if (chunk.web?.uri) {
        groundingLinks.push({
          title: chunk.web.title || chunk.web.uri,
          uri: chunk.web.uri,
          sourceType: 'web',
        });
      }
      if (chunk.maps?.uri) {
        groundingLinks.push({
          title: chunk.maps.title || 'Google Maps Place',
          uri: chunk.maps.uri,
          sourceType: 'maps',
          snippet: chunk.maps.placeAnswerSources?.reviewSnippets?.[0]?.text,
        });
      }
    }

    const replyText = (response.text || '').trim();
    if (!replyText) {
      throw new Error('Gemini returned an empty text response');
    }

    const groundingSuffix =
      params.groundingMode === 'googleSearch'
        ? ' + Google Search Grounding'
        : params.groundingMode === 'googleMaps'
        ? ' + Google Maps Grounding'
        : '';

    return {
      reply: replyText,
      engine: `Live Gemini (${effectiveModel}${groundingSuffix})`,
      modelUsed: effectiveModel,
      isLiveGemini: true,
      provenance: 'LIVE',
      groundingLinks,
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Gemini API call failed';
    logStructured('WARN', 'frostai_provider_fallback', { reason });
    return {
      reply: buildDeterministicProtocolAdvisory(
        params.prompt,
        params.role,
        params.incidents,
        params.resources,
        params.weather
      ),
      engine: 'Deterministic Winter Protocol Fallback (Live AI Unavailable)',
      modelUsed: 'deterministic-fallback',
      isLiveGemini: false,
      provenance: 'ESTIMATED',
      unavailableReason: reason,
      groundingLinks: [],
    };
  }
}

export interface DecisionsTriageResponse {
  model: string;
  method: 'gemini_decisions_api' | 'rule_based_triage';
  isLiveDecisionApi: boolean;
  isCalibratedProbability: boolean;
  unavailableReason?: string;
  lifeSafetyEscalation: {
    answer: 'yes' | 'no';
    pYes: number | null;
    pNo: number | null;
    label: string;
  };
  dispatchRouting: {
    recommendedUnit: string;
    probabilities: Record<string, number> | null;
    rationale: string;
  };
  severityRubric: {
    mostLikelyScore: number;
    expectedScore: number | null;
    scaleLabel: string;
  };
}

const UNIT_CHOICE_CRITERIA: Record<string, { label: string; description: string }> = {
  plow_brine_rig: {
    label: '511 Heavy Plow & Brine Rig',
    description: 'Snowdrifts, unplowed arterial roads, heavy accumulation, or black ice hazards.',
  },
  utility_line_crew: {
    label: 'Utility Feeder Line Crew',
    description: 'Power outages, downed electric lines, transformer arcing, or substation disruptions.',
  },
  medical_warming_unit: {
    label: 'Mobile Medical Warming Unit',
    description: 'Hypothermia risk, oxygen/medical-device power loss, or stranded vulnerable occupants.',
  },
  volunteer_welfare_check: {
    label: 'Municipal Volunteer Welfare Check',
    description: 'Non-emergency neighbor checks, walkway clearing, or community supply support.',
  },
};

const SEVERITY_RUBRIC_CRITERIA = [
  'Level 0 — Routine Observation: minor weather note with no service or safety disruption.',
  'Level 1 — Localized Winter Advisory: isolated slick spot or routine winter caution.',
  'Level 2 — Moderate Arterial or Infrastructure Disruption: blocked roadway or localized utility impact.',
  'Level 3 — High Sector Hazard Requiring Priority Unit: major arterial closure, widespread outage, or cold exposure.',
  'Level 4 — Immediate Life-Safety & Grid Emergency: medical power loss, entrapment, carbon monoxide risk, or severe hypothermia danger.',
];

function severityScaleLabel(score: number): string {
  if (score >= 4) return 'Level 4 — Immediate Life-Safety & Grid Emergency';
  if (score === 3) return 'Level 3 — High Sector Hazard Requiring Priority Unit';
  if (score === 2) return 'Level 2 — Moderate Arterial or Infrastructure Disruption';
  if (score === 1) return 'Level 1 — Localized Winter Advisory';
  return 'Level 0 — Routine Observation';
}

export interface DecisionsApiRequestPayload {
  model: 'gemini-decision-1';
  input: string;
  questions: {
    life_safety_escalation: {
      type: 'noul';
      instructions: string;
      criteria: {
        true_description: string;
        false_description: string;
      };
    };
    dispatch_unit: {
      type: 'choice';
      instructions: string;
      criteria: Record<string, string>;
    };
    severity_rubric: {
      type: 'score';
      instructions: string;
      criteria: string[];
    };
  };
}

export function buildDecisionsCreatePayload(params: {
  title: string;
  category: string;
  description: string;
  locationName: string;
  pavementTempF: number;
}): DecisionsApiRequestPayload {
  const inputContext = `Frostline Winter Emergency Operations Center (EOC) Triage Report:
Incident Title: ${params.title}
Category: ${params.category}
Location: ${params.locationName}
Observed Air/Pavement Temp: ${params.pavementTempF}°F
Field Description: ${params.description}`;

  const choiceCriteria: Record<string, string> = {};
  for (const [key, meta] of Object.entries(UNIT_CHOICE_CRITERIA)) {
    choiceCriteria[key] = meta.description;
  }

  return {
    model: 'gemini-decision-1',
    input: inputContext,
    questions: {
      life_safety_escalation: {
        type: 'noul',
        instructions:
          'Does this winter incident report indicate immediate life-safety, hypothermia, medical-power, carbon monoxide, or entrapment risk requiring priority responder escalation?',
        criteria: {
          true_description:
            'Immediate threat to life, medical-device power loss, entrapment, CO hazard, or severe cold exposure.',
          false_description:
            'Routine observation, minor delay, or non-life-threatening snow/ice nuisance.',
        },
      },
      dispatch_unit: {
        type: 'choice',
        instructions:
          'Select the primary emergency response unit category most appropriate for human responder review.',
        criteria: choiceCriteria,
      },
      severity_rubric: {
        type: 'score',
        instructions:
          'Rate the operational severity of this winter incident on the ordered rubric from lowest (0) to highest (4).',
        criteria: SEVERITY_RUBRIC_CRITERIA,
      },
    },
  };
}

export interface RawDecisionsApiAnswer {
  type?: 'noul' | 'choice' | 'score';
  noul?: number;
  choice?: string;
  score?: number;
  confidence?: number;
  probabilities?: Record<string, number>;
  legend?: Record<string, string>;
}

export function parseDecisionsApiResponse(result: {
  answers?: Record<string, RawDecisionsApiAnswer>;
}): DecisionsTriageResponse {
  const answers = result?.answers;
  const esc = answers?.life_safety_escalation;
  const unit = answers?.dispatch_unit;
  const rubric = answers?.severity_rubric;

  if (!esc || !unit || !rubric) {
    throw new Error('Malformed Decisions API response: missing expected answers object');
  }

  // Official noul response returns `noul` = P(true) in [0.01, 0.99] and `confidence`
  const rawNoul = Number(esc.noul);
  if (esc.type !== 'noul' || !Number.isFinite(rawNoul)) {
    throw new Error('Malformed Decisions API response: life_safety_escalation missing noul probability');
  }
  const pYes = Number(Math.max(0, Math.min(1, rawNoul)).toFixed(3));
  const pNo = Number((1 - pYes).toFixed(3));
  const escAnswer: 'yes' | 'no' = pYes >= 0.5 ? 'yes' : 'no';

  // Official choice response returns `choice` (option ID) and `probabilities` map
  const chosenKey = typeof unit.choice === 'string' ? unit.choice : '';
  const recommendedUnit =
    UNIT_CHOICE_CRITERIA[chosenKey]?.label || UNIT_CHOICE_CRITERIA.volunteer_welfare_check.label;

  let mappedUnitProbabilities: Record<string, number> | null = null;
  if (unit.probabilities && typeof unit.probabilities === 'object') {
    mappedUnitProbabilities = {};
    for (const [k, prob] of Object.entries(unit.probabilities)) {
      const label = UNIT_CHOICE_CRITERIA[k]?.label || k;
      if (Number.isFinite(Number(prob))) {
        mappedUnitProbabilities[label] = Number(Number(prob).toFixed(3));
      }
    }
  }

  // Official score response returns `score` (probability-weighted expected index) and `probabilities`
  const rawExpected = Number(rubric.score);
  const expectedScore = Number.isFinite(rawExpected) ? Number(rawExpected.toFixed(2)) : null;

  let topIndex = expectedScore !== null ? Math.round(expectedScore) : 2;
  if (rubric.probabilities && typeof rubric.probabilities === 'object') {
    const sorted = Object.entries(rubric.probabilities).sort(([, a], [, b]) => Number(b) - Number(a));
    if (sorted.length > 0 && Number.isFinite(Number(sorted[0][0]))) {
      topIndex = Number(sorted[0][0]);
    }
  }
  const mostLikelyScore = Math.max(0, Math.min(4, Math.round(topIndex)));

  return {
    model: 'gemini-decision-1 (Live Decisions API v1beta)',
    method: 'gemini_decisions_api',
    isLiveDecisionApi: true,
    isCalibratedProbability: true,
    lifeSafetyEscalation: {
      answer: escAnswer,
      pYes,
      pNo,
      label: 'Model-calibrated likelihood via gemini-decision-1 (human responder verification required)',
    },
    dispatchRouting: {
      recommendedUnit,
      probabilities: mappedUnitProbabilities,
      rationale: 'Ranked via Gemini Decisions API calibrated choice distribution.',
    },
    severityRubric: {
      mostLikelyScore,
      expectedScore,
      scaleLabel: severityScaleLabel(mostLikelyScore),
    },
  };
}

function buildHonestRuleBasedTriage(params: {
  title: string;
  category: string;
  description: string;
  unavailableReason: string;
}): DecisionsTriageResponse {
  const text = `${params.title} ${params.category} ${params.description}`.toLowerCase();
  const isPower =
    text.includes('power') || text.includes('substation') || text.includes('feeder') || text.includes('outage');
  const isMedical =
    text.includes('oxygen') ||
    text.includes('medical') ||
    text.includes('hypothermia') ||
    text.includes('ventilator') ||
    text.includes('stranded') ||
    text.includes('trapped');
  const isRoad =
    text.includes('ice') || text.includes('snow') || text.includes('drift') || text.includes('bridge') || text.includes('road');

  let recommendedUnit = UNIT_CHOICE_CRITERIA.volunteer_welfare_check.label;
  let rationale = 'Rule-based keyword routing (human responder verification required).';
  let score = 1;
  let escalate: 'yes' | 'no' = 'no';

  if (isMedical) {
    recommendedUnit = UNIT_CHOICE_CRITERIA.medical_warming_unit.label;
    rationale = 'Matched life-safety / medical vulnerability keywords (rule-based, not probabilistic).';
    score = 4;
    escalate = 'yes';
  } else if (isPower) {
    recommendedUnit = UNIT_CHOICE_CRITERIA.utility_line_crew.label;
    rationale = 'Matched power/substation outage keywords (rule-based, not probabilistic).';
    score = 3;
    escalate = 'yes';
  } else if (isRoad) {
    recommendedUnit = UNIT_CHOICE_CRITERIA.plow_brine_rig.label;
    rationale = 'Matched snow/ice roadway hazard keywords (rule-based, not probabilistic).';
    score = 2;
    escalate = 'no';
  }

  return {
    model: 'Rule-Based Triage Fallback (NOT Calibrated AI Probability)',
    method: 'rule_based_triage',
    isLiveDecisionApi: false,
    isCalibratedProbability: false,
    unavailableReason: params.unavailableReason,
    lifeSafetyEscalation: {
      answer: escalate,
      pYes: null,
      pNo: null,
      label: 'Rule-based classification (no calibrated probability available offline)',
    },
    dispatchRouting: {
      recommendedUnit,
      probabilities: null,
      rationale,
    },
    severityRubric: {
      mostLikelyScore: score,
      expectedScore: null,
      scaleLabel: severityScaleLabel(score),
    },
  };
}

/**
 * Uses the officially documented Gemini Decisions API schema (`ai.decisions.create` on `v1beta`
 * with `model: 'gemini-decision-1'`, `questions.{key}.{type, instructions, criteria}`, and `result.answers`).
 * Never disguises a deterministic fallback as calibrated probability.
 */
export async function runDecisionsTriage(params: {
  title: string;
  category: string;
  description: string;
  locationName: string;
  pavementTempF: number;
}): Promise<DecisionsTriageResponse> {
  const apiKey = getConfiguredGeminiApiKey();
  if (!apiKey) {
    return buildHonestRuleBasedTriage({
      ...params,
      unavailableReason: 'GEMINI_API_KEY is not configured; using transparent rule-based fallback.',
    });
  }

  try {
    const decisionsAi = getV1BetaAiClient(apiKey);
    const payload = buildDecisionsCreatePayload(params);

    type DecisionsCreateClient = {
      decisions?: {
        create: (req: DecisionsApiRequestPayload) => Promise<{
          answers?: Record<string, RawDecisionsApiAnswer>;
        }>;
      };
    };

    const client = decisionsAi as unknown as DecisionsCreateClient;
    if (!client.decisions || typeof client.decisions.create !== 'function') {
      throw new Error('Configured @google/genai SDK does not expose decisions.create');
    }

    const result = await withTimeout(
      client.decisions.create(payload),
      AI_REQUEST_TIMEOUT_MS,
      'Gemini Decisions API'
    );

    return parseDecisionsApiResponse(result);
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Decisions API request failed';
    logStructured('WARN', 'decisions_api_fallback', { reason });
    return buildHonestRuleBasedTriage({
      ...params,
      unavailableReason: `Gemini Decisions API unavailable (${reason}); showing transparent rule-based triage.`,
    });
  }
}

/**
 * Analyzes an actual uploaded document via gemini-4-hydrogen.
 * NEVER fabricates a predetermined emergency summary when file data is missing or analysis fails.
 */
export async function analyzeUploadedDocument(params: {
  fileName: string;
  mimeType: string;
  fileData: string;
  question?: string;
}): Promise<
  | { ok: true; fileName: string; engine: string; isLiveGemini: true; summary: string }
  | { ok: false; statusCode: number; error: string }
> {
  const fileName = params.fileName.trim().slice(0, 160);
  const mimeType = params.mimeType.trim().toLowerCase();
  const fileData = params.fileData.trim();

  if (!fileData) {
    return {
      ok: false,
      statusCode: 400,
      error: 'A non-empty document file upload is required. Frostline does not fabricate document summaries.',
    };
  }

  if (!ALLOWED_DOCUMENT_MIME_TYPES.has(mimeType)) {
    return {
      ok: false,
      statusCode: 400,
      error: `Unsupported file MIME type "${mimeType}". Allowed: PDF, TXT, CSV, PNG, JPEG, WEBP, DOCX, XLSX, PPTX.`,
    };
  }

  const byteSize = estimateBase64ByteLength(fileData);
  if (byteSize <= 0 || byteSize > MAX_DOCUMENT_BYTES) {
    return {
      ok: false,
      statusCode: 413,
      error: `Document payload size (${byteSize} bytes) must be between 1 byte and 10 MB.`,
    };
  }

  const apiKey = getConfiguredGeminiApiKey();
  if (!apiKey) {
    return {
      ok: false,
      statusCode: 503,
      error:
        'Live document analysis is unavailable because GEMINI_API_KEY is not configured. No synthetic summary was substituted.',
    };
  }

  const question =
    params.question && params.question.trim().length > 0
      ? params.question.trim().slice(0, 500)
      : 'Extract operational winter hazards, cited capacities, risks, and action items strictly from the uploaded document.';

  try {
    const ai = getDefaultAiClient(apiKey);

    const response = await withTimeout(
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [
          {
            inlineData: {
              mimeType,
              data: fileData,
            },
          },
          {
            text: `You are an Emergency Operations Center analyst inside Frostline.
Analyze ONLY the attached document (${fileName}) and answer: ${question}
If information is not present in the document, explicitly state that it is not present — NEVER invent capacities, locations, or figures.
Provide a concise structured brief (under 220 words):
1. Findings directly stated in the document
2. Risks or gaps identified
3. Recommended responder follow-up`,
          },
        ],
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      }),
      AI_REQUEST_TIMEOUT_MS,
      'Document Analysis'
    );

    const summary = (response.text || '').trim();
    if (!summary) {
      return {
        ok: false,
        statusCode: 502,
        error: 'Document analysis returned an empty response from the AI provider.',
      };
    }

    return {
      ok: true,
      fileName,
      engine: 'Live Gemini Document Extraction (gemini-4-hydrogen)',
      isLiveGemini: true,
      summary,
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Document analysis failed';
    logStructured('WARN', 'doc_analysis_error', { fileName, mimeType, reason });
    return {
      ok: false,
      statusCode: 503,
      error: `Document analysis failed (${reason}). Please retry or review the document manually.`,
    };
  }
}

/**
 * Transcribes actual user-recorded audio via gemini-3.5-transcribe on v1beta.
 * NEVER fabricates a fictional winter incident transcript when audio is missing or fails.
 */
export async function transcribeFieldAudio(params: {
  audioData: string;
  mimeType: string;
}): Promise<
  | {
      ok: true;
      transcript: string;
      suggestedCategory: string;
      suggestedSeverity: IncidentSeverity;
      engine: string;
      isLiveGemini: true;
    }
  | { ok: false; statusCode: number; error: string }
> {
  const audioData = params.audioData.trim();
  const baseMime = params.mimeType.split(';')[0].trim().toLowerCase();

  if (!audioData) {
    return {
      ok: false,
      statusCode: 400,
      error:
        'No recorded audio payload was provided. Enable microphone access or enter your incident report manually.',
    };
  }

  if (!ALLOWED_AUDIO_MIME_TYPES.has(baseMime)) {
    return {
      ok: false,
      statusCode: 400,
      error: `Unsupported audio MIME type "${baseMime}".`,
    };
  }

  const byteSize = estimateBase64ByteLength(audioData);
  if (byteSize <= 0 || byteSize > MAX_AUDIO_BYTES) {
    return {
      ok: false,
      statusCode: 413,
      error: `Audio payload size (${byteSize} bytes) must be between 1 byte and 8 MB.`,
    };
  }

  const apiKey = getConfiguredGeminiApiKey();
  if (!apiKey) {
    return {
      ok: false,
      statusCode: 503,
      error:
        'Live voice transcription is unavailable because GEMINI_API_KEY is not configured. Please type your incident report manually.',
    };
  }

  try {
    const v1betaAi = getV1BetaAiClient(apiKey);

    const response = await withTimeout(
      v1betaAi.models.generateContent({
        model: 'gemini-3.5-transcribe',
        contents: [
          {
            inlineData: {
              mimeType: baseMime,
              data: audioData,
            },
          },
          {
            text: 'Transcribe this winter emergency voice memo verbatim. If the audio is silent or unintelligible, reply with "[UNINTELLIGIBLE]".',
          },
        ],
      }),
      AI_REQUEST_TIMEOUT_MS,
      'Audio Transcription'
    );

    const transcript = (response.text || '').trim();
    if (!transcript || transcript === '[UNINTELLIGIBLE]') {
      return {
        ok: false,
        statusCode: 422,
        error: 'Audio could not be transcribed clearly. Please re-record or type the incident details manually.',
      };
    }

    const lower = transcript.toLowerCase();
    const suggestedCategory =
      lower.includes('power') || lower.includes('outage') || lower.includes('feeder')
        ? 'Power outages'
        : lower.includes('heat') || lower.includes('furnace')
        ? 'Heating failures'
        : lower.includes('ice') || lower.includes('icy') || lower.includes('black ice')
        ? 'Dangerous icy surfaces'
        : lower.includes('assist') || lower.includes('stranded') || lower.includes('medical')
        ? 'People requiring assistance'
        : 'Snow-covered or blocked roads';

    const suggestedSeverity: IncidentSeverity =
      lower.includes('critical') || lower.includes('trapped') || lower.includes('hypothermia')
        ? 'Critical'
        : lower.includes('blocked') || lower.includes('outage') || lower.includes('bridge')
        ? 'High'
        : 'Moderate';

    return {
      ok: true,
      transcript,
      suggestedCategory,
      suggestedSeverity,
      engine: 'Live Audio Transcription (gemini-3.5-transcribe)',
      isLiveGemini: true,
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Transcription provider failed';
    logStructured('WARN', 'audio_transcribe_error', { reason });
    return {
      ok: false,
      statusCode: 503,
      error: `Voice transcription failed (${reason}). Your form fields were preserved — please enter details manually.`,
    };
  }
}

/**
 * Generates emergency acoustic speech via v1beta `gemini-3.8-flash-lite-tts` (returns audio/wav).
 */
export async function synthesizeBroadcastSpeech(params: {
  text: string;
  voiceName?: string;
}): Promise<{
  audioBase64: string | null;
  mimeType: string;
  sampleRate: number;
  engine: string;
  isLiveTts: boolean;
  unavailableReason?: string;
  text: string;
}> {
  const text = params.text.trim().slice(0, 800);
  const voiceName = (params.voiceName || 'Kore').trim().slice(0, 32);

  const apiKey = getConfiguredGeminiApiKey();
  if (!apiKey) {
    return {
      audioBase64: null,
      mimeType: 'audio/wav',
      sampleRate: 24000,
      engine: 'Browser Web Speech Fallback (GEMINI_API_KEY Not Configured)',
      isLiveTts: false,
      unavailableReason: 'GEMINI_API_KEY is not configured on the server.',
      text,
    };
  }

  try {
    const ttsAi = getV1BetaAiClient(apiKey);

    const response = await withTimeout(
      ttsAi.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text,
                speechMetadata: {
                  style: 'Clear, calm emergency broadcast announcer',
                },
              } as Record<string, unknown>,
            ],
          },
        ],
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
        },
      }),
      AI_REQUEST_TIMEOUT_MS,
      'Broadcast TTS'
    );

    const inline = response.candidates?.[0]?.content?.parts?.[0]?.inlineData;
    const audioBase64 = inline?.data || null;
    const mimeType = inline?.mimeType || 'audio/wav';

    if (!audioBase64) {
      throw new Error('TTS model returned no inline audio payload');
    }

    return {
      audioBase64,
      mimeType,
      sampleRate: 24000,
      engine: `Live Acoustic Broadcast (gemini-3.8-flash-lite-tts · ${voiceName})`,
      isLiveTts: true,
      text,
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'TTS request failed';
    logStructured('WARN', 'broadcast_tts_fallback', { reason });
    return {
      audioBase64: null,
      mimeType: 'audio/wav',
      sampleRate: 24000,
      engine: 'Browser Web Speech Fallback (Live TTS Unavailable)',
      isLiveTts: false,
      unavailableReason: reason,
      text,
    };
  }
}

function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

/**
 * Deterministic eligibility & proximity filtering FIRST, then optional gemini-embedding-2 semantic ranking.
 */
export async function matchIncidentsAndResources(params: {
  queryText: string;
  lat?: number;
  lng?: number;
  incidents: IncidentRecord[];
  resources: EmergencyResource[];
}): Promise<{
  engine: string;
  isLiveEmbedding: boolean;
  matches: Array<{
    id: string;
    kind: 'Incident' | 'Resource';
    title: string;
    subtitle: string;
    status: string;
    similarity: number;
    rationale: string;
  }>;
}> {
  const lat = Number.isFinite(params.lat) ? Number(params.lat) : 44.9778;
  const lng = Number.isFinite(params.lng) ? Number(params.lng) : -93.265;
  const lowerQuery = params.queryText.toLowerCase();

  // Deterministic pre-filtering on operational eligibility and requirements
  const deterministicResources = matchEmergencyResources(
    {
      lat,
      lng,
      needsMedicalPower:
        lowerQuery.includes('oxygen') ||
        lowerQuery.includes('medical') ||
        lowerQuery.includes('power') ||
        lowerQuery.includes('dialysis'),
      needsAccessibility:
        lowerQuery.includes('wheelchair') ||
        lowerQuery.includes('accessible') ||
        lowerQuery.includes('ada'),
    },
    params.resources
  ).filter((r) => r.eligibilityPassed);

  const candidateItems = [
    ...params.incidents
      .filter((i) => i.status !== 'Resolved')
      .map((inc) => ({
        id: inc.id,
        kind: 'Incident' as const,
        title: inc.title,
        subtitle: `${inc.category} · ${inc.locationName} (${inc.severity} · ${inc.dataOrigin})`,
        status: inc.status,
        rationale: `Active ${inc.severity} incident (${inc.verified ? 'Verified' : 'Unverified'}).`,
        textForEmbedding: `${inc.title}. ${inc.category}. ${inc.description}. Location: ${inc.locationName}`,
      })),
    ...deterministicResources.map((r) => ({
      id: r.resource.id,
      kind: 'Resource' as const,
      title: r.resource.name,
      subtitle: `${r.resource.category} · ${r.distanceMiles} mi · ${r.estimatedOpenCapacity} published slots`,
      status: r.resource.verificationStatus,
      rationale: r.rationale.join(' '),
      textForEmbedding: `${r.resource.name}. ${r.resource.category}. ${r.resource.address}. Services: ${r.resource.services.join(', ')}`,
    })),
  ];

  const lexicalFallback = () => {
    const tokens = lowerQuery.split(/[^a-z0-9]+/).filter((t) => t.length > 2);
    const ranked = candidateItems
      .map((c) => {
        const hay = c.textForEmbedding.toLowerCase();
        const hits = tokens.filter((t) => hay.includes(t)).length;
        const score = Number((hits / Math.max(1, tokens.length)).toFixed(3));
        return {
          id: c.id,
          kind: c.kind,
          title: c.title,
          subtitle: c.subtitle,
          status: c.status,
          similarity: score,
          rationale: c.rationale,
        };
      })
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, 4);

    return {
      engine: 'Deterministic Eligibility Filter + Lexical Overlap Ranking',
      isLiveEmbedding: false,
      matches: ranked,
    };
  };

  const apiKey = getConfiguredGeminiApiKey();
  if (!apiKey || candidateItems.length === 0) {
    return lexicalFallback();
  }

  try {
    const ai = getDefaultAiClient(apiKey);

    const embedRes = await withTimeout(
      ai.models.embedContent({
        model: 'gemini-embedding-2',
        contents: [params.queryText, ...candidateItems.map((c) => c.textForEmbedding)],
      }),
      AI_REQUEST_TIMEOUT_MS,
      'Gemini Embeddings'
    );

    const vectors = embedRes.embeddings?.map((e) => e.values || []) || [];
    if (vectors.length < candidateItems.length + 1 || vectors[0].length === 0) {
      return lexicalFallback();
    }

    const queryVec = vectors[0];
    const matches = candidateItems
      .map((item, idx) => ({
        id: item.id,
        kind: item.kind,
        title: item.title,
        subtitle: item.subtitle,
        status: item.status,
        similarity: Number(cosineSimilarity(queryVec, vectors[idx + 1]).toFixed(3)),
        rationale: item.rationale,
      }))
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, 4);

    return {
      engine: 'Deterministic Eligibility Filter + gemini-embedding-2 Semantic Ranking',
      isLiveEmbedding: true,
      matches,
    };
  } catch (err) {
    logStructured('WARN', 'embeddings_fallback', {
      reason: err instanceof Error ? err.message : 'embedding_error',
    });
    return lexicalFallback();
  }
}
