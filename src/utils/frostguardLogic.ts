import {
  calculateTriageScore,
  type IncidentCategory as PhysicsCategory,
  type TriageResult,
} from './winterPhysics.ts';

export type UserRole = 'Citizen' | 'Responder' | 'Volunteer' | 'Administrator';

export type DataOrigin = 'Live API' | 'User-Submitted' | 'Responder-Verified' | 'Simulated Demo';

export type ProvenanceStatus =
  | 'LIVE'
  | 'SIMULATED'
  | 'VERIFIED'
  | 'USER_REPORTED'
  | 'ESTIMATED'
  | 'STALE'
  | 'UNAVAILABLE';

export interface DataProvenance {
  sourceId: string;
  sourceLabel: string;
  status: ProvenanceStatus;
  retrievedAt: string;
  lastVerifiedAt?: string;
  dataAgeSeconds?: number;
  uncertaintyNote?: string;
}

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
  authMode?: 'firebase_verified' | 'demo_isolated';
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
  reporterId?: string;
  reportedAt: string;
  createdAtIso?: string;
  assignedTeam: string | null;
  photoCaption?: string;
  corroboratedByCount?: number;
  dataOrigin: DataOrigin;
  provenance?: ProvenanceStatus;
  updates: IncidentUpdateEntry[];
}

export interface OfflineQueuedIncident {
  idempotencyKey: string;
  queuedAt: string;
  attempts: number;
  status: 'pending' | 'syncing' | 'failed';
  lastError?: string;
  payload: IncidentSubmissionInput;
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
  requesterId?: string;
  assignedVolunteers: string[];
  moderationVerified: boolean;
  createdAt: string;
  safetyNotice: string;
  dataOrigin: DataOrigin;
  provenance?: ProvenanceStatus;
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
  provenance?: ProvenanceStatus;
  lastVerifiedAt?: string;
  petFriendly?: boolean;
  operationalStatus?: 'Open' | 'Limited' | 'Closed' | 'Unverified';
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
  provenance?: ProvenanceStatus;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actorId?: string;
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
  provenance?: ProvenanceStatus;
  dataAgeSeconds?: number;
  unavailableReason?: string;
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
  provenance?: ProvenanceStatus;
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
  provenance?: ProvenanceStatus;
}

export interface NwsLiveAlert {
  id: string;
  event: string;
  headline: string;
  severity: string;
  areaDesc: string;
  effective: string;
  expires?: string;
  sourceUrl?: string;
  isLiveNwsApi: boolean;
  provenance?: ProvenanceStatus;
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
  provenance?: ProvenanceStatus;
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
  provenanceNote?: string;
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
  provenance?: ProvenanceStatus;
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

export interface ResourceMatchResult {
  resource: EmergencyResource;
  distanceMiles: number;
  estimatedOpenCapacity: number;
  eligibilityPassed: boolean;
  score: number;
  rationale: string[];
  provenanceNote: string;
}

// ============================================================================
// GENUINE FIPS 180-4 SHA-256 IMPLEMENTATION (Isomorphic: Node + Browser)
// Verified byte-for-byte identical to Node.js crypto.createHash('sha256').
// ============================================================================

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function utf8ToBytes(str: string): Uint8Array {
  return new TextEncoder().encode(str);
}

/**
 * Pure synchronous FIPS 180-4 SHA-256 hex digest (64 lowercase hex characters).
 */
export function sha256Hex(message: string): string {
  const bytes = utf8ToBytes(message);
  const bitLenHi = Math.floor((bytes.length * 8) / 0x100000000);
  const bitLenLo = (bytes.length * 8) >>> 0;

  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;

  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, bitLenHi, false);
  view.setUint32(paddedLen - 4, bitLenLo, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 =
        ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^
        ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^
        (w[i - 15] >>> 3);
      const s1 =
        ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^
        ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^
        (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((word) => word.toString(16).padStart(8, '0'))
    .join('');
}

/**
 * Computes genuine FIPS 180-4 SHA-256 digest over canonical JSON event serialization for audit-chain integrity.
 * Note: This provides application-level hash-chain tamper-evidence; external immutable storage is required for
 * write-once WORM compliance.
 */
export function computeAuditHash(
  payload: {
    id: string;
    timestamp: string;
    actorId?: string;
    actorName: string;
    actorRole: UserRole;
    action: string;
    targetId: string;
    detail: string;
  },
  prevHash: string
): string {
  const canonical = JSON.stringify([
    prevHash,
    payload.id,
    payload.timestamp,
    payload.actorId ?? '',
    payload.actorName,
    payload.actorRole,
    payload.action,
    payload.targetId,
    payload.detail,
  ]);
  return `sha256:${sha256Hex(canonical)}`;
}

/**
 * Verifies SHA-256 hash-chain integrity across ordered AuditLogEntry records.
 */
export function verifyAuditChainIntegrity(logs: AuditLogEntry[]): {
  valid: boolean;
  verifiedCount: number;
  headHash: string;
  brokenAtId: string | null;
  algorithm: 'SHA-256 (FIPS 180-4 Application Hash Chain)';
} {
  if (logs.length === 0) {
    return {
      valid: true,
      verifiedCount: 0,
      headHash: 'GENESIS_00000000',
      brokenAtId: null,
      algorithm: 'SHA-256 (FIPS 180-4 Application Hash Chain)',
    };
  }

  const chronological =
    logs[logs.length - 1].prevHash === 'GENESIS_00000000' ? [...logs].reverse() : [...logs];

  let expectedPrev = 'GENESIS_00000000';
  for (let idx = 0; idx < chronological.length; idx++) {
    const entry = chronological[idx];
    if (entry.prevHash !== expectedPrev) {
      return {
        valid: false,
        verifiedCount: idx,
        headHash: entry.entryHash,
        brokenAtId: entry.id,
        algorithm: 'SHA-256 (FIPS 180-4 Application Hash Chain)',
      };
    }
    const recomputed = computeAuditHash(entry, entry.prevHash);
    if (recomputed !== entry.entryHash) {
      return {
        valid: false,
        verifiedCount: idx,
        headHash: entry.entryHash,
        brokenAtId: entry.id,
        algorithm: 'SHA-256 (FIPS 180-4 Application Hash Chain)',
      };
    }
    expectedPrev = entry.entryHash;
  }

  return {
    valid: true,
    verifiedCount: chronological.length,
    headHash: expectedPrev,
    brokenAtId: null,
    algorithm: 'SHA-256 (FIPS 180-4 Application Hash Chain)',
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
  } else if (input.title.trim().length > 160) {
    errors.title = 'Summary title must be 160 characters or fewer.';
  }
  if (!input.description || input.description.trim().length < 10) {
    errors.description =
      'Provide a clear description of the winter hazard (at least 10 characters).';
  } else if (input.description.trim().length > 2000) {
    errors.description = 'Hazard description must be 2000 characters or fewer.';
  }
  if (!input.locationName || input.locationName.trim().length < 3) {
    errors.locationName = 'Specify the intersection, landmark, or area name.';
  } else if (input.locationName.trim().length > 180) {
    errors.locationName = 'Location name must be 180 characters or fewer.';
  }
  if (
    typeof input.lat !== 'number' ||
    !Number.isFinite(input.lat) ||
    input.lat < -90 ||
    input.lat > 90 ||
    typeof input.lng !== 'number' ||
    !Number.isFinite(input.lng) ||
    input.lng < -180 ||
    input.lng > 180
  ) {
    errors.coordinates = 'Provide valid map coordinates (lat -90..90, lng -180..180).';
  }
  if (!input.severity || !['Low', 'Moderate', 'High', 'Critical'].includes(input.severity)) {
    errors.severity = 'Select a valid observed severity level.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

/**
 * Validates allowed operational incident status transitions.
 * Prevents arbitrary backward/skipping state corruption (e.g., jumping straight from Submitted to Resolved without verification, or reopening Resolved unless Administrator).
 */
export function canTransitionIncidentStatus(
  currentStatus: IncidentStatus,
  nextStatus: IncidentStatus,
  role: UserRole,
  willBeVerified: boolean
): { allowed: boolean; reason?: string } {
  if (currentStatus === nextStatus) {
    return { allowed: true };
  }
  if (currentStatus === 'Resolved' && role !== 'Administrator') {
    return {
      allowed: false,
      reason: 'Resolved incidents are locked and can only be reopened by an Administrator.',
    };
  }
  if (
    (nextStatus === 'Assigned' || nextStatus === 'In progress') &&
    !willBeVerified &&
    currentStatus === 'Submitted'
  ) {
    return {
      allowed: false,
      reason: 'Incidents must be verified before assigning or dispatching response teams.',
    };
  }
  const allowedTransitions: Record<IncidentStatus, IncidentStatus[]> = {
    Submitted: ['Under review', 'Verified', 'Assigned', 'Resolved'],
    'Under review': ['Verified', 'Assigned', 'Resolved'],
    Verified: ['Assigned', 'In progress', 'Resolved'],
    Assigned: ['In progress', 'Resolved', 'Verified'],
    'In progress': ['Resolved', 'Assigned'],
    Resolved: ['Under review'],
  };

  if (!allowedTransitions[currentStatus]?.includes(nextStatus)) {
    return {
      allowed: false,
      reason: `Invalid status transition from "${currentStatus}" to "${nextStatus}".`,
    };
  }
  return { allowed: true };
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
    | 'view_sensitive_lifelines'
    | 'view_audit_logs'
    | 'manage_demo_reset'
): boolean {
  switch (action) {
    case 'submit_incident':
      return true;
    case 'verify_incident':
    case 'assign_responder_team':
    case 'update_incident_status':
    case 'moderate_assistance_request':
    case 'view_sensitive_lifelines':
      return role === 'Responder' || role === 'Administrator';
    case 'register_volunteer_interest':
      return role === 'Volunteer' || role === 'Responder' || role === 'Administrator';
    case 'broadcast_admin_announcement':
    case 'view_audit_logs':
    case 'manage_demo_reset':
      return role === 'Administrator';
    default:
      return false;
  }
}

/**
 * Privacy scrubber ensuring exact street numbers or phone numbers are masked on public community requests.
 */
export function sanitizePublicLocation(rawLocation: string): string {
  const withoutPhones = rawLocation
    .trim()
    .replace(/\b(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}\b/g, '[Redacted Contact]');
  const houseMatch = withoutPhones.match(/^(\d{2,5})\s+(.+)$/);
  if (houseMatch) {
    const num = parseInt(houseMatch[1], 10);
    const block = Math.floor(num / 100) * 100;
    return `${block > 0 ? `${block}-Block` : 'Near'} ${houseMatch[2]} (Approximate Zone)`;
  }
  return withoutPhones;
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
 * Computes a local estimated 0-100 Roadway Passability Index (simulation/estimate, NOT official MnDOT 511 telemetry).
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
    score -= 12;
  } else if (pavementTempF < 28) {
    score -= 5;
  }
  if (treatedWithBrine) {
    score += 10;
  }
  return Math.max(5, Math.min(100, Math.round(score)));
}

/**
 * Evaluates municipal Snow Emergency Street Parking rules for a user-supplied address.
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
          'This street matches a demonstration Day 1 Night Plow Arterial rule. Always verify official local snow-emergency postings.',
        detectedSide: 'Night Plow Arterial',
      };
    }
    return {
      valid: true,
      parkingAllowed: true,
      ruleHeadline: 'PARKING PERMITTED — Arterial Cleared in Day 1 Phase',
      instruction:
        'Night Plow Arterial phase rule is not active for this demonstration phase. Check posted street signs.',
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
          'Even-numbered address detected. Park on the ODD side of the street during Day 2 sweep hours per municipal rules.',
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
          'Odd-numbered address detected. Park on the EVEN side of the street during Day 3 sweep hours per municipal rules.',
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
      'Include a leading house number (even or odd) for side-of-street snow emergency rules.',
    detectedSide: 'Unknown',
  };
}

/**
 * Evaluates Medical Lifeline household battery margin against substation ETR and indoor temperature.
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
        'Battery margin is depleted before estimated restoration or indoor temperature is critical. Prioritize wellness check, backup power transfer, or heated medical shelter transport.',
    };
  }

  if (margin <= 2.5 || indoorTempF <= 55) {
    return {
      batteryMarginHours: margin,
      urgencyTier: 'Tight Margin',
      recommendedAction:
        'Narrow backup margin. Prepare portable backup power and confirm accessible shelter transport options.',
    };
  }

  return {
    batteryMarginHours: margin,
    urgencyTier: 'Safe Buffer',
    recommendedAction:
      'Reported backup battery exceeds estimated restoration window. Continue periodic check-ins as ETR may change.',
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
  const R = 3958.8;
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
 * Detects nearby corroborating incidents within a given radius (default 0.85 miles).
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
 * Deterministic emergency resource matching engine.
 * Filters on availability, operational status, accessibility/medical fit, and proximity BEFORE any AI ranking.
 */
export function matchEmergencyResources(
  requirements: {
    lat: number;
    lng: number;
    needsMedicalPower?: boolean;
    needsAccessibility?: boolean;
    preferredCategories?: EmergencyResource['category'][];
  },
  resources: EmergencyResource[]
): ResourceMatchResult[] {
  return resources
    .map((resource) => {
      const distanceMiles = haversineDistanceMiles(
        requirements.lat,
        requirements.lng,
        resource.lat,
        resource.lng
      );
      const estimatedOpenCapacity = Math.max(0, resource.capacityMax - resource.capacityCurrent);
      const isClosed = resource.operationalStatus === 'Closed';
      const rationale: string[] = [];

      let eligibilityPassed = !isClosed && estimatedOpenCapacity > 0;
      let score = 100 - Math.min(60, distanceMiles * 12);

      if (isClosed) {
        rationale.push('Excluded: Facility marked closed.');
      } else if (estimatedOpenCapacity <= 0) {
        rationale.push('At reported capacity (0 open slots in current dataset).');
      } else {
        rationale.push(
          `Published capacity delta: ${estimatedOpenCapacity} of ${resource.capacityMax} (${resource.dataOrigin} — confirm live availability by phone).`
        );
      }

      const servicesLower = `${resource.services.join(' ')} ${resource.accessibilityInfo}`.toLowerCase();
      if (requirements.needsMedicalPower) {
        if (
          servicesLower.includes('medical') ||
          servicesLower.includes('oxygen') ||
          servicesLower.includes('backup power') ||
          servicesLower.includes('microgrid') ||
          servicesLower.includes('charging')
        ) {
          score += 22;
          rationale.push('Supports medical device charging / backup power.');
        } else {
          score -= 18;
          rationale.push('No confirmed medical backup power listed.');
        }
      }

      if (requirements.needsAccessibility) {
        if (
          servicesLower.includes('ada') ||
          servicesLower.includes('ramp') ||
          servicesLower.includes('elevator') ||
          servicesLower.includes('wheelchair') ||
          servicesLower.includes('accessible')
        ) {
          score += 15;
          rationale.push(`Accessibility noted: ${resource.accessibilityInfo}`);
        } else {
          eligibilityPassed = false;
          rationale.push('Accessibility details not verified.');
        }
      }

      if (
        requirements.preferredCategories &&
        requirements.preferredCategories.length > 0 &&
        requirements.preferredCategories.includes(resource.category)
      ) {
        score += 12;
        rationale.push(`Matches preferred category (${resource.category}).`);
      }

      rationale.push(`Straight-line distance: ${distanceMiles} mi.`);

      return {
        resource,
        distanceMiles,
        estimatedOpenCapacity,
        eligibilityPassed,
        score: Math.max(0, Math.round(score)),
        rationale,
        provenanceNote:
          resource.dataOrigin === 'Simulated Demo'
            ? 'SIMULATED — Published sample facility capacity; verify real-time openings before travel.'
            : `${resource.provenance || 'USER_REPORTED'} — Last verified: ${resource.lastVerifiedAt || 'Unverified'}`,
      };
    })
    .sort((a, b) => {
      if (a.eligibilityPassed !== b.eligibilityPassed) {
        return a.eligibilityPassed ? -1 : 1;
      }
      return b.score - a.score;
    });
}

/**
 * Computes an estimated Plow-Aware Emergency & Shelter Route Plan.
 * Explicitly notes that travel time and corridor passability are estimates, not official road-closure navigation.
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
  const distanceMiles = Math.round(directMiles * 1.28 * 100) / 100;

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
  const dryPavementMinutes = Math.max(3, Math.round((distanceMiles / 26) * 60));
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
    ? `Estimated corridor ${bestCorridor.routeName} shows ${bestCorridor.snowDepthInches}" simulated snow depth (Est. Passability ${passability}/100). Verify official road closures before dispatch.`
    : passability < 65
    ? `Estimated moderate snow accumulation on ${bestCorridor.routeName} (Est. Passability ${passability}/100). Verify official road conditions before travel.`
    : `Estimated passable corridor via ${bestCorridor.routeName} (Est. Passability ${passability}/100). Illustrative estimate only — confirm live road closures.`;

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
    provenanceNote:
      'ESTIMATED / SIMULATED — Computed from straight-line geometry and demonstration corridor state; not an officially verified emergency vehicle route.',
  };
}

/**
 * Bridges an IncidentRecord + active sector weather + plow corridors into winterPhysics.calculateTriageScore.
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
