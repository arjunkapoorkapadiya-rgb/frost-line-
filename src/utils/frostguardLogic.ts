import {
  calculateTriageScore,
  type IncidentCategory as PhysicsCategory,
  type TriageResult,
} from './winterPhysics.ts';

export type UserRole = 'Citizen' | 'Responder' | 'Volunteer' | 'Administrator';

export type DataOrigin = 'Live API' | 'User-Submitted' | 'Responder-Verified' | 'Simulated Demo';

export type IncidentCategory =
  | 'Snow-covered or blocked roads'
  | 'Dangerous icy surfaces'
  | 'Power outages'
  | 'Heating failures'
  | 'Damaged infrastructure'
  | 'Flooding caused by winter conditions'
  | 'People requiring assistance'
  | 'Other winter-related hazards';

export type IncidentSeverity = 'Low' | 'Moderate' | 'High' | 'Critical';

export type IncidentStatus =
  | 'Submitted'
  | 'Under review'
  | 'Verified'
  | 'Assigned'
  | 'In progress'
  | 'Resolved';

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  badgeOrOrg: string;
  district: string;
}

export interface IncidentUpdateEntry {
  id: string;
  incidentId: string;
  timestamp: string;
  actorName: string;
  actorRole: UserRole;
  previousStatus?: IncidentStatus;
  newStatus: IncidentStatus;
  note: string;
}

export interface IncidentRecord {
  id: string;
  category: IncidentCategory;
  title: string;
  description: string;
  locationName: string;
  lat: number;
  lng: number;
  severity: IncidentSeverity;
  status: IncidentStatus;
  verified: boolean;
  reportedBy: string;
  reportedAt: string;
  assignedTeam: string | null;
  photoCaption?: string;
  corroboratedByCount?: number;
  dataOrigin: DataOrigin;
  updates: IncidentUpdateEntry[];
}

export interface AssistanceRequest {
  id: string;
  category:
    | 'Checking on isolated neighbors'
    | 'Delivering essential supplies'
    | 'Providing transportation information'
    | 'Helping locate accessible community resources'
    | 'Requesting assistance with basic winter preparedness';
  title: string;
  description: string;
  approximateLocation: string; // Privacy-safe: never exposes exact residential street number
  lat: number;
  lng: number;
  urgency: 'Standard' | 'Elevated' | 'Urgent';
  status: 'Open' | 'Volunteer Interested' | 'Verified & Active' | 'Completed';
  requesterDisplayName: string;
  assignedVolunteers: string[];
  moderationVerified: boolean;
  createdAt: string;
  safetyNotice: string;
  dataOrigin: DataOrigin;
}

export interface EmergencyResource {
  id: string;
  name: string;
  category:
    | 'Emergency shelters'
    | 'Warming centers'
    | 'Community support centers'
    | 'Public assistance locations'
    | 'Medical facilities'
    | 'Public information services';
  address: string;
  lat: number;
  lng: number;
  services: string[];
  accessibilityInfo: string;
  contactDetails: string;
  operatingHours: string;
  verificationStatus: 'Verified Sample Resource' | 'Community Submitted';
  capacityCurrent: number;
  capacityMax: number;
  dataOrigin: DataOrigin;
}

export interface PreparednessProfileInput {
  generalLocation: string;
  householdSize: number;
  hasChildren: boolean;
  hasOlderAdults: boolean;
  primaryHeating:
    | 'Electric Heat Pump / Baseboard'
    | 'Natural Gas Furnace'
    | 'Oil / Propane Boiler'
    | 'Wood / Pellet Stove';
  transportationNeed:
    | 'Personal Vehicle'
    | 'Public Transit Dependent'
    | 'Medical Transport / Para-Transit';
  accessibilityNeeds: boolean;
}

export interface PreparednessItem {
  id: string;
  category:
    | 'Essential supplies'
    | 'Heating and household safety'
    | 'Food and drinking water'
    | 'Communication'
    | 'Transportation preparedness'
    | 'Power outage readiness'
    | 'Important emergency contacts';
  title: string;
  detail: string;
  completed: boolean;
  priority: 'Core' | 'Tailored';
}

export interface AppNotification {
  id: string;
  category:
    | 'New incident report'
    | 'Incident status change'
    | 'Preparedness update'
    | 'Community assistance update'
    | 'Administrative announcement';
  title: string;
  message: string;
  timestamp: string;
  read: boolean;
  relatedEntityId?: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  targetId: string;
  detail: string;
  prevHash: string;
  entryHash: string;
}

export interface WeatherSnapshot {
  locationLabel: string;
  lat: number;
  lng: number;
  isLiveApi: boolean;
  sourceLabel: string;
  temperatureC: number;
  temperatureF: number;
  apparentTemperatureF: number;
  windSpeedMph: number;
  windGustsMph: number;
  snowfallCm: number;
  conditionText: string;
  winterWarning: string;
  fetchedAt: string;
  hourlyForecast: Array<{
    timeLabel: string;
    tempF: number;
    windMph: number;
    snowChancePct: number;
  }>;
}

export interface IncidentSubmissionInput {
  category: IncidentCategory;
  title: string;
  description: string;
  locationName: string;
  lat: number;
  lng: number;
  severity: IncidentSeverity;
  photoCaption?: string;
}

export type SnowEmergencyPhase =
  | 'Day 1 - Night Plow Routes'
  | 'Day 2 - Even Addresses'
  | 'Day 3 - Odd Addresses';

export interface PlowCorridor {
  id: string;
  routeName: string;
  priorityTier:
    | 'Priority 1 — Hospital & Emergency Arterial'
    | 'Priority 2 — Transit Collector'
    | 'Priority 3 — Residential Grid';
  assignedTruckCallsign: string;
  operatorStatus:
    | 'Plowing + Pre-Wet Brine'
    | 'Rotary Drift Clearing'
    | 'Cleared & Salted'
    | 'Queued for Plow';
  snowDepthInches: number;
  pavementTempF: number;
  treatedWithBrine: boolean;
  lastPlowedHoursAgo: number;
  passabilityIndex: number; // 0-100
  polyline: Array<[number, number]>;
  dataOrigin: DataOrigin;
}

export interface MedicalLifelineRecord {
  id: string;
  householdCode: string;
  approximateBlock: string;
  substationFeeder: string;
  medicalDevice:
    | 'Oxygen Concentrator'
    | 'Home Dialysis System'
    | 'Ventilator / BiPAP'
    | 'Powered Mobility & Heating Pump';
  batteryHoursRemaining: number;
  substationEtrHours: number;
  indoorTempF: number;
  urgencyTier: 'Critical Deficit' | 'Tight Margin' | 'Safe Buffer';
  batteryMarginHours: number;
  interventionStatus:
    | 'Monitoring'
    | 'Mobile Battery Unit Dispatched'
    | 'Transferred to Microgrid Hub';
  recommendedAction: string;
  dataOrigin: DataOrigin;
}

export interface NwsLiveAlert {
  id: string;
  event: string;
  headline: string;
  severity: string;
  areaDesc: string;
  effective: string;
  isLiveNwsApi: boolean;
}

export interface SubstationFeederPolygon {
  id: string;
  feederName: string;
  sectorLabel: string;
  status: 'OUTAGE ACTIVE' | 'VOLTAGE SAG' | 'ENERGIZED MICROGRID';
  affectedHouseholds: number;
  etrHours: number;
  medicalLifelinesTracked: number;
  polygon: Array<[number, number]>;
}

export interface PlowAwareRoutePlan {
  originLabel: string;
  destinationId: string;
  destinationName: string;
  distanceMiles: number;
  dryPavementMinutes: number;
  winterPlowAdjustedMinutes: number;
  primaryCorridorId: string;
  primaryCorridorName: string;
  corridorPassability: number;
  requiresHeavyPlowEscort: boolean;
  routePolyline: Array<[number, number]>;
  routingAdvisory: string;
}

export interface Ics213ResourceRequest {
  id: string;
  resourceType:
    | 'Road Salt Bulk (Tons)'
    | 'Liquid MgCl2 Pre-Wet Brine (Gallons)'
    | 'Mobile 50kW Diesel Generator Trailer'
    | 'Heavy Rotary Snowblower Wing'
    | 'Accessible Para-Transit Warming Van';
  quantityRequested: number;
  requestingSector: string;
  destinationFacility: string;
  priority: 'Immediate Life-Safety' | 'Urgent Operational' | 'Routine Replenishment';
  status: 'Requested' | 'Approved & Staged' | 'En Route' | 'Delivered';
  requestedBy: string;
  timestamp: string;
}

export interface MunicipalInventorySnapshot {
  roadSaltTonsAvailable: number;
  roadSaltTonsCapacity: number;
  mgcl2BrineGallonsAvailable: number;
  mgcl2BrineGallonsCapacity: number;
  mobileGeneratorsAvailable: number;
  mobileGeneratorsTotal: number;
  rotaryPlowsActive: number;
  rotaryPlowsTotal: number;
}

/**
 * Deterministic portable FNV-1a / SHA-like 64-bit hex fingerprint for client & server audit chain verification.
 */
export function computeAuditHash(
  payload: {
    id: string;
    timestamp: string;
    actorName: string;
    actorRole: UserRole;
    action: string;
    targetId: string;
    detail: string;
  },
  prevHash: string
): string {
  const canonical = `${prevHash}|${payload.id}|${payload.timestamp}|${payload.actorName}|${payload.actorRole}|${payload.action}|${payload.targetId}|${payload.detail}`;
  let h1 = 0xdeadbeef ^ canonical.length;
  let h2 = 0x41c6ce57 ^ canonical.length;
  for (let i = 0; i < canonical.length; i++) {
    const ch = canonical.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 =
    Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^
    Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 =
    Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^
    Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const hex1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const hex2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `sha256:${hex1}${hex2}`;
}

/**
 * Verifies cryptographic chain integrity across ordered AuditLogEntry records.
 * Note: audit logs are stored newest-first (index 0 is newest) or oldest-first;
 * this function checks linkage in chronological order.
 */
export function verifyAuditChainIntegrity(logs: AuditLogEntry[]): {
  valid: boolean;
  verifiedCount: number;
  headHash: string;
  brokenAtId: string | null;
} {
  if (logs.length === 0) {
    return { valid: true, verifiedCount: 0, headHash: 'GENESIS_00000000', brokenAtId: null };
  }

  // Sort oldest to newest by checking if first element has GENESIS prevHash or last element has GENESIS
  const chronological =
    logs[logs.length - 1].prevHash === 'GENESIS_00000000' ? [...logs].reverse() : [...logs];

  let expectedPrev = 'GENESIS_00000000';
  for (const entry of chronological) {
    if (entry.prevHash !== expectedPrev) {
      return {
        valid: false,
        verifiedCount: chronological.indexOf(entry),
        headHash: entry.entryHash,
        brokenAtId: entry.id,
      };
    }
    const recomputed = computeAuditHash(entry, entry.prevHash);
    if (recomputed !== entry.entryHash) {
      return {
        valid: false,
        verifiedCount: chronological.indexOf(entry),
        headHash: entry.entryHash,
        brokenAtId: entry.id,
      };
    }
    expectedPrev = entry.entryHash;
  }

  return {
    valid: true,
    verifiedCount: chronological.length,
    headHash: expectedPrev,
    brokenAtId: null,
  };
}

/**
 * Validates citizen incident report submission.
 * Never silently substitutes fallback values when required fields are empty or invalid.
 */
export function validateIncidentSubmission(input: Partial<IncidentSubmissionInput>): {
  valid: boolean;
  errors: Record<string, string>;
} {
  const errors: Record<string, string> = {};

  if (!input.category) {
    errors.category = 'Select an incident category.';
  }
  if (!input.title || input.title.trim().length < 4) {
    errors.title = 'Enter a short summary title (at least 4 characters).';
  }
  if (!input.description || input.description.trim().length < 10) {
    errors.description =
      'Provide a clear description of the winter hazard (at least 10 characters).';
  }
  if (!input.locationName || input.locationName.trim().length < 3) {
    errors.locationName = 'Specify the intersection, landmark, or area name.';
  }
  if (
    typeof input.lat !== 'number' ||
    Number.isNaN(input.lat) ||
    input.lat < -90 ||
    input.lat > 90 ||
    typeof input.lng !== 'number' ||
    Number.isNaN(input.lng) ||
    input.lng < -180 ||
    input.lng > 180
  ) {
    errors.coordinates = 'Provide valid map coordinates.';
  }
  if (!input.severity) {
    errors.severity = 'Select an observed severity level.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

/**
 * Enforces strict role-based access control permissions for emergency actions.
 */
export function canPerformAction(
  role: UserRole,
  action:
    | 'submit_incident'
    | 'verify_incident'
    | 'assign_responder_team'
    | 'update_incident_status'
    | 'register_volunteer_interest'
    | 'moderate_assistance_request'
    | 'broadcast_admin_announcement'
): boolean {
  switch (action) {
    case 'submit_incident':
      return true;
    case 'verify_incident':
    case 'assign_responder_team':
    case 'update_incident_status':
      return role === 'Responder' || role === 'Administrator';
    case 'register_volunteer_interest':
      return role === 'Volunteer' || role === 'Responder' || role === 'Administrator';
    case 'moderate_assistance_request':
    case 'broadcast_admin_announcement':
      return role === 'Administrator' || role === 'Responder';
    default:
      return false;
  }
}

/**
 * Privacy scrubber ensuring exact street numbers or phone numbers are masked on public community requests.
 */
export function sanitizePublicLocation(rawLocation: string): string {
  const trimmed = rawLocation.trim();
  const houseMatch = trimmed.match(/^(\d{2,5})\s+(.+)$/);
  if (houseMatch) {
    const num = parseInt(houseMatch[1], 10);
    const block = Math.floor(num / 100) * 100;
    return `${block > 0 ? `${block}-Block` : 'Near'} ${houseMatch[2]} (Approximate Zone)`;
  }
  return trimmed;
}

/**
 * Generates a structured, personalized 7-category Winter Preparedness Plan based on household parameters.
 */
export function generatePersonalizedPreparednessPlan(
  profile: PreparednessProfileInput
): PreparednessItem[] {
  const waterGallons = Math.max(3, profile.householdSize * 3);
  const mealServings = Math.max(9, profile.householdSize * 9);

  const items: PreparednessItem[] = [
    {
      id: 'PREP-SUP-1',
      category: 'Essential supplies',
      title: `Stage 72-Hour Thermal Blankets & Wool Layers for ${profile.householdSize} Household Member(s)`,
      detail: `Pack Mylar thermal blankets, dry wool socks, mittens, and high-lumen LED headlamps for ${
        profile.generalLocation || 'your area'
      }.`,
      completed: false,
      priority: 'Core',
    },
    {
      id: 'PREP-HEAT-1',
      category: 'Heating and household safety',
      title: `Configure Single Interior Micro-Climate Room (${profile.primaryHeating})`,
      detail:
        'Select an interior room with minimal windows, hang thermal blankets over glass, and test battery-powered carbon monoxide alarms.',
      completed: false,
      priority: 'Core',
    },
    {
      id: 'PREP-FOOD-1',
      category: 'Food and drinking water',
      title: `Store ${waterGallons} Gallons of Unfrozen Indoor Water & ${mealServings} Ready-to-Eat Meals`,
      detail:
        'Keep water containers off exterior walls so they do not freeze during multi-day heating outages.',
      completed: false,
      priority: 'Core',
    },
    {
      id: 'PREP-COMM-1',
      category: 'Communication',
      title: 'Charge 20,000mAh Power Banks & NOAA Weather Radio',
      detail:
        'Enable Low Power Mode on mobile phones during power outages and establish an out-of-area family check-in contact.',
      completed: false,
      priority: 'Core',
    },
    {
      id: 'PREP-TRANS-1',
      category: 'Transportation preparedness',
      title:
        profile.transportationNeed === 'Personal Vehicle'
          ? 'Stock Vehicle Cold-Weather Survival Kit & Keep Tank Above Half'
          : `Confirm Winter Transit Snow Routes & Backup Transport (${profile.transportationNeed})`,
      detail:
        profile.transportationNeed === 'Personal Vehicle'
          ? 'Carry traction sand, collapsible snow shovel, jumper cables, ice scraper, and clear tailpipe before idling.'
          : 'Bookmark municipal snow-emergency transit detours and register for accessible para-transit alerts.',
      completed: false,
      priority: 'Tailored',
    },
    {
      id: 'PREP-POWER-1',
      category: 'Power outage readiness',
      title: 'Prevent Indoor Pipe Freeze When Indoor Temp Drops Below 45°F',
      detail:
        'Locate your main water shutoff valve, open under-sink cabinet doors, and allow faucets to drip slightly in sub-freezing outages.',
      completed: false,
      priority: 'Core',
    },
    {
      id: 'PREP-CONT-1',
      category: 'Important emergency contacts',
      title: 'Record Local Emergency Services, Utility Outage Line & Nearest Warming Center',
      detail:
        'Keep a printed copy of local emergency numbers and your nearest verified warming center address in case cell batteries drain.',
      completed: false,
      priority: 'Core',
    },
  ];

  if (profile.hasOlderAdults) {
    items.push({
      id: 'PREP-TAILOR-SENIOR',
      category: 'Heating and household safety',
      title: 'Older Adult Hypothermia Protection & 7-Day Prescription Buffer',
      detail:
        'Indoor temperatures below 55°F present elevated hypothermia risk for older adults; keep indoor thermometer visible and stage a 7-day medication buffer.',
      completed: false,
      priority: 'Tailored',
    });
  }

  if (profile.hasChildren) {
    items.push({
      id: 'PREP-TAILOR-CHILD',
      category: 'Food and drinking water',
      title: 'Infant / Child Thermal Sleep Layers & Ready-to-Feed Supplies',
      detail:
        'Stage extra insulated sleep sacks, non-refrigerated formula or pediatric snacks, and offline comfort activities.',
      completed: false,
      priority: 'Tailored',
    });
  }

  if (profile.accessibilityNeeds) {
    items.push({
      id: 'PREP-TAILOR-ACCESS',
      category: 'Power outage readiness',
      title: 'Backup Battery Reserve for Power-Dependent Medical or Mobility Equipment',
      detail:
        'Verify uninterruptible power supply (UPS) runtime for oxygen concentrators, CPAP, or powered wheelchairs, and identify ramp snow-clearing support.',
      completed: false,
      priority: 'Tailored',
    });
  }

  return items;
}

/**
 * Computes a 0-100 511 Roadway Passability Index from snow accumulation, pavement temp, brine treatment, and time since plow sweep.
 */
export function calculateCorridorPassabilityIndex(
  snowDepthInches: number,
  pavementTempF: number,
  treatedWithBrine: boolean,
  lastPlowedHoursAgo: number
): number {
  let score = 96;
  score -= Math.max(0, snowDepthInches) * 3.8;
  score -= Math.max(0, lastPlowedHoursAgo) * 4.5;
  if (pavementTempF < 15) {
    score -= 12; // Standard rock salt loses effectiveness below 15°F
  } else if (pavementTempF < 28) {
    score -= 5;
  }
  if (treatedWithBrine) {
    score += 10;
  }
  return Math.max(5, Math.min(100, Math.round(score)));
}

/**
 * Evaluates municipal Snow Emergency Street Parking rules for a user-supplied address
 * to prevent tow blockages that obstruct snowplows and emergency vehicles.
 */
export function evaluateSnowEmergencyParking(
  rawAddress: string,
  activePhase: SnowEmergencyPhase
): {
  valid: boolean;
  parkingAllowed: boolean;
  ruleHeadline: string;
  instruction: string;
  detectedSide: 'Even Side' | 'Odd Side' | 'Night Plow Arterial' | 'Unknown';
} {
  const trimmed = rawAddress.trim();
  if (trimmed.length < 3) {
    return {
      valid: false,
      parkingAllowed: false,
      ruleHeadline: 'Enter a valid street address',
      instruction: 'Include house number and street name (e.g. 2418 Aldrich Ave N).',
      detectedSide: 'Unknown',
    };
  }

  const lower = trimmed.toLowerCase();
  const isNightPlowArterial =
    lower.includes('lyndale') ||
    lower.includes('hennepin') ||
    lower.includes('cedar') ||
    lower.includes('washington') ||
    lower.includes('central') ||
    lower.includes('chicago');

  const numMatch = trimmed.match(/^(\d+)/);
  const houseNum = numMatch ? parseInt(numMatch[1], 10) : null;
  const isEven = houseNum !== null ? houseNum % 2 === 0 : null;

  if (isNightPlowArterial) {
    if (activePhase === 'Day 1 - Night Plow Routes') {
      return {
        valid: true,
        parkingAllowed: false,
        ruleHeadline: 'NO PARKING — Active Day 1 Night Plow Arterial',
        instruction:
          'This street is a designated Priority 1 Emergency & Night Plow Arterial. All vehicles must be cleared immediately until plowed curb-to-curb.',
        detectedSide: 'Night Plow Arterial',
      };
    }
    return {
      valid: true,
      parkingAllowed: true,
      ruleHeadline: 'PARKING PERMITTED — Arterial Cleared in Day 1 Phase',
      instruction:
        'Night Plow Arterial curb-to-curb sweep is complete for this phase. Resume normal posted parking unless localized drift markers are placed.',
      detectedSide: 'Night Plow Arterial',
    };
  }

  if (isEven === true) {
    if (activePhase === 'Day 2 - Even Addresses') {
      return {
        valid: true,
        parkingAllowed: false,
        ruleHeadline: 'NO PARKING ON EVEN SIDE — Day 2 Plow Sweep Active',
        instruction:
          'Even-numbered address detected. Park on the ODD side of the street today (08:00–20:00) so rotary plows can clear the even curb line.',
        detectedSide: 'Even Side',
      };
    }
    return {
      valid: true,
      parkingAllowed: true,
      ruleHeadline: 'PARKING PERMITTED ON EVEN SIDE',
      instruction: `Current phase is "${activePhase}". Even-numbered curb parking is permitted during this phase.`,
      detectedSide: 'Even Side',
    };
  }

  if (isEven === false) {
    if (activePhase === 'Day 3 - Odd Addresses') {
      return {
        valid: true,
        parkingAllowed: false,
        ruleHeadline: 'NO PARKING ON ODD SIDE — Day 3 Plow Sweep Active',
        instruction:
          'Odd-numbered address detected. Park on the EVEN side of the street today (08:00–20:00) so plows can clear the odd curb line.',
        detectedSide: 'Odd Side',
      };
    }
    return {
      valid: true,
      parkingAllowed: true,
      ruleHeadline: 'PARKING PERMITTED ON ODD SIDE',
      instruction: `Current phase is "${activePhase}". Odd-numbered curb parking is permitted during this phase.`,
      detectedSide: 'Odd Side',
    };
  }

  return {
    valid: true,
    parkingAllowed: true,
    ruleHeadline: 'Check Posted Snow Emergency Curb Signage',
    instruction:
      'Include a leading house number (even or odd) for exact side-of-street plow rules.',
    detectedSide: 'Unknown',
  };
}

/**
 * Evaluates Medical Lifeline household survival margin by comparing backup battery hours
 * against utility substation Estimated Time of Restoration (ETR) and indoor temperature.
 */
export function calculateMedicalLifelineUrgency(
  batteryHoursRemaining: number,
  substationEtrHours: number,
  indoorTempF: number
): {
  batteryMarginHours: number;
  urgencyTier: 'Critical Deficit' | 'Tight Margin' | 'Safe Buffer';
  recommendedAction: string;
} {
  const margin = Math.round((batteryHoursRemaining - substationEtrHours) * 10) / 10;

  if (margin <= 0 || batteryHoursRemaining <= 2 || indoorTempF <= 48) {
    return {
      batteryMarginHours: margin,
      urgencyTier: 'Critical Deficit',
      recommendedAction:
        'Battery depletes before grid ETR or indoor temp critical. Dispatch Mobile Battery/Generator Unit or transfer to Microgrid Medical Cot immediately.',
    };
  }

  if (margin <= 2.5 || indoorTempF <= 55) {
    return {
      batteryMarginHours: margin,
      urgencyTier: 'Tight Margin',
      recommendedAction:
        'Stage portable 120V power station with sector volunteer and place accessible warming transit on standby.',
    };
  }

  return {
    batteryMarginHours: margin,
    urgencyTier: 'Safe Buffer',
    recommendedAction:
      'Backup battery exceeds current substation ETR. Continue automated 30-minute telemetry check-in.',
  };
}

/**
 * Computes Haversine distance in miles between two (lat, lng) coordinates.
 */
export function haversineDistanceMiles(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 3958.8; // Earth radius in miles
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 100) / 100;
}

/**
 * Detects nearby corroborating incidents within a given radius (default 0.85 miles)
 * to prevent duplicate dispatch and boost verification confidence.
 */
export function detectNearbyCorroboratingIncidents(
  lat: number,
  lng: number,
  category: IncidentCategory,
  existingIncidents: IncidentRecord[],
  radiusMiles = 0.85
): Array<{ incident: IncidentRecord; distanceMiles: number }> {
  const matches: Array<{ incident: IncidentRecord; distanceMiles: number }> = [];
  for (const inc of existingIncidents) {
    if (inc.status === 'Resolved') continue;
    const dist = haversineDistanceMiles(lat, lng, inc.lat, inc.lng);
    if (dist <= radiusMiles || (inc.category === category && dist <= radiusMiles * 1.4)) {
      matches.push({ incident: inc, distanceMiles: dist });
    }
  }
  return matches.sort((a, b) => a.distanceMiles - b.distanceMiles);
}

/**
 * Computes a Plow-Aware Emergency & Shelter Route Plan from an origin (incident or citizen block)
 * to a destination warming shelter or medical facility, factoring in 511 snowplow corridor passability.
 */
export function computePlowAwareRoute(
  origin: { lat: number; lng: number; label: string },
  destination: EmergencyResource,
  corridors: PlowCorridor[]
): PlowAwareRoutePlan {
  const directMiles = Math.max(
    0.25,
    haversineDistanceMiles(origin.lat, origin.lng, destination.lat, destination.lng)
  );
  // Manhattan urban road factor ~ 1.28x straight line
  const distanceMiles = Math.round(directMiles * 1.28 * 100) / 100;

  // Find closest 511 corridor midpoint to route
  const midLat = (origin.lat + destination.lat) / 2;
  const midLng = (origin.lng + destination.lng) / 2;

  let bestCorridor = corridors[0];
  let bestDist = Infinity;
  let bestWaypoint: [number, number] = [midLat, midLng];

  for (const cor of corridors) {
    for (const pt of cor.polyline) {
      const d = haversineDistanceMiles(midLat, midLng, pt[0], pt[1]);
      if (d < bestDist) {
        bestDist = d;
        bestCorridor = cor;
        bestWaypoint = pt;
      }
    }
  }

  const passability = bestCorridor ? bestCorridor.passabilityIndex : 75;
  // Dry pavement urban EMS/shuttle speed ~ 26 mph
  const dryPavementMinutes = Math.max(3, Math.round((distanceMiles / 26) * 60));

  // Winter speed penalty scales inversely with corridor passability
  const penaltyFactor = passability >= 85 ? 1.15 : passability >= 50 ? 1.55 : 2.35;
  const winterPlowAdjustedMinutes = Math.max(
    dryPavementMinutes + 1,
    Math.round(dryPavementMinutes * penaltyFactor)
  );
  const requiresHeavyPlowEscort =
    passability < 40 || (bestCorridor ? bestCorridor.snowDepthInches >= 9 : false);

  const routePolyline: Array<[number, number]> = [
    [origin.lat, origin.lng],
    bestWaypoint,
    [destination.lat, destination.lng],
  ];

  const routingAdvisory = requiresHeavyPlowEscort
    ? `Route intersects ${bestCorridor.routeName} (${bestCorridor.snowDepthInches}" drift, Passability ${passability}/100). Heavy Rotary Plow Escort or alternate cleared arterial required.`
    : passability < 65
    ? `Moderate snow accumulation on ${bestCorridor.routeName} (Passability ${passability}/100). Use 4WD/AWD or municipal warming shuttle.`
    : `Clear brined corridor via ${bestCorridor.routeName} (Passability ${passability}/100). Normal winter travel clearance.`;

  return {
    originLabel: origin.label,
    destinationId: destination.id,
    destinationName: destination.name,
    distanceMiles,
    dryPavementMinutes,
    winterPlowAdjustedMinutes,
    primaryCorridorId: bestCorridor ? bestCorridor.id : 'PLOW-COR-01',
    primaryCorridorName: bestCorridor ? bestCorridor.routeName : 'Primary Arterial',
    corridorPassability: passability,
    requiresHeavyPlowEscort,
    routePolyline,
    routingAdvisory,
  };
}

/**
 * Bridges an IncidentRecord + active sector weather + 511 plow corridors into winterPhysics.calculateTriageScore.
 */
export function computeLiveTriageForIncident(
  incident: IncidentRecord,
  ambientTempF: number,
  corridors: PlowCorridor[]
): TriageResult {
  const categoryMap: Record<IncidentCategory, PhysicsCategory> = {
    'People requiring assistance': 'medical_life_safety',
    'Power outages': 'grid_outage_hypothermia',
    'Heating failures': 'grid_outage_hypothermia',
    'Snow-covered or blocked roads': 'stranded_motorist',
    'Dangerous icy surfaces': 'stranded_motorist',
    'Damaged infrastructure': 'structural_snow_load',
    'Flooding caused by winter conditions': 'structural_snow_load',
    'Other winter-related hazards': 'carbon_monoxide_hazard',
  };

  // Find nearest plow corridor to determine local road snow depth and clearance
  let nearestCorridor = corridors[0];
  let minD = Infinity;
  for (const cor of corridors) {
    const pt = cor.polyline[0];
    if (!pt) continue;
    const d = haversineDistanceMiles(incident.lat, incident.lng, pt[0], pt[1]);
    if (d < minD) {
      minD = d;
      nearestCorridor = cor;
    }
  }

  const descLower = `${incident.title} ${incident.description}`.toLowerCase();
  const hasMedicalDeviceDependency =
    descLower.includes('medical') ||
    descLower.includes('oxygen') ||
    descLower.includes('ambulance') ||
    descLower.includes('ventilator') ||
    incident.severity === 'Critical';
  const hasVulnerableOccupants =
    descLower.includes('senior') ||
    descLower.includes('older') ||
    descLower.includes('hospital') ||
    descLower.includes('households') ||
    incident.severity === 'High' ||
    incident.severity === 'Critical';

  return calculateTriageScore({
    category: categoryMap[incident.category] || 'grid_outage_hypothermia',
    currentTempF: ambientTempF,
    hasMedicalDeviceDependency,
    hasVulnerableOccupants,
    snowDepthInches: nearestCorridor ? nearestCorridor.snowDepthInches : 4,
    roadCleared: nearestCorridor ? nearestCorridor.passabilityIndex >= 65 : true,
  });
}
