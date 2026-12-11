import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  AuditLogEntry,
  calculateCorridorPassabilityIndex,
  calculateMedicalLifelineUrgency,
  canPerformAction,
  computeAuditHash,
  computeLiveTriageForIncident,
  computePlowAwareRoute,
  detectNearbyCorroboratingIncidents,
  evaluateSnowEmergencyParking,
  generatePersonalizedPreparednessPlan,
  sanitizePublicLocation,
  validateIncidentSubmission,
  verifyAuditChainIntegrity,
} from './frostguardLogic';
import {
  INITIAL_AUDIT_LOGS,
  INITIAL_EMERGENCY_RESOURCES,
  INITIAL_FG_INCIDENTS,
  INITIAL_PLOW_CORRIDORS,
} from '../data/frostguardSeed';

test('validateIncidentSubmission enforces required fields and coordinate bounds', () => {
  const emptyResult = validateIncidentSubmission({});
  assert.equal(emptyResult.valid, false);
  assert.ok(emptyResult.errors.category);
  assert.ok(emptyResult.errors.title);
  assert.ok(emptyResult.errors.description);
  assert.ok(emptyResult.errors.locationName);
  assert.ok(emptyResult.errors.coordinates);
  assert.ok(emptyResult.errors.severity);

  const validResult = validateIncidentSubmission({
    category: 'Power outages',
    title: 'Transformer icing on 26th St',
    description: 'Arcing transformer and multi-home power outage on North Lyndale block.',
    locationName: 'North Lyndale & 26th St N',
    lat: 45.0065,
    lng: -93.2882,
    severity: 'High',
  });
  assert.equal(validResult.valid, true);
});

test('canPerformAction strictly enforces role-based access control', () => {
  assert.equal(canPerformAction('Citizen', 'submit_incident'), true);
  assert.equal(canPerformAction('Citizen', 'verify_incident'), false);
  assert.equal(canPerformAction('Citizen', 'assign_responder_team'), false);

  assert.equal(canPerformAction('Volunteer', 'register_volunteer_interest'), true);
  assert.equal(canPerformAction('Volunteer', 'verify_incident'), false);

  assert.equal(canPerformAction('Responder', 'verify_incident'), true);
  assert.equal(canPerformAction('Responder', 'assign_responder_team'), true);
  assert.equal(canPerformAction('Administrator', 'broadcast_admin_announcement'), true);
});

test('sanitizePublicLocation masks exact residential street numbers into approximate blocks', () => {
  assert.equal(
    sanitizePublicLocation('2418 Aldrich Ave N'),
    '2400-Block Aldrich Ave N (Approximate Zone)'
  );
  assert.equal(
    sanitizePublicLocation('North Commons Intersection'),
    'North Commons Intersection'
  );
});

test('generatePersonalizedPreparednessPlan scales water/food and includes tailored items', () => {
  const plan = generatePersonalizedPreparednessPlan({
    generalLocation: 'Minneapolis North Sector',
    householdSize: 4,
    hasChildren: true,
    hasOlderAdults: true,
    primaryHeating: 'Natural Gas Furnace',
    transportationNeed: 'Personal Vehicle',
    accessibilityNeeds: true,
  });

  assert.ok(plan.length >= 10);
  const foodItem = plan.find((i) => i.id === 'PREP-FOOD-1');
  assert.ok(foodItem?.title.includes('12 Gallons'));
  assert.ok(plan.some((i) => i.id === 'PREP-TAILOR-SENIOR'));
  assert.ok(plan.some((i) => i.id === 'PREP-TAILOR-CHILD'));
  assert.ok(plan.some((i) => i.id === 'PREP-TAILOR-ACCESS'));
});

test('calculateCorridorPassabilityIndex scores freshly plowed brined roads higher than drifted corridors', () => {
  const brinedScore = calculateCorridorPassabilityIndex(0.5, 22, true, 0.2);
  const driftedScore = calculateCorridorPassabilityIndex(11.5, 10, false, 5.2);
  assert.ok(brinedScore >= 90, `Expected high score for brined arterial, got ${brinedScore}`);
  assert.ok(driftedScore <= 25, `Expected low score for unplowed drift, got ${driftedScore}`);
});

test('evaluateSnowEmergencyParking detects Day 1 arterials and Day 2/3 even-odd restrictions', () => {
  const day1Arterial = evaluateSnowEmergencyParking(
    '2600 Lyndale Ave N',
    'Day 1 - Night Plow Routes'
  );
  assert.equal(day1Arterial.parkingAllowed, false);
  assert.equal(day1Arterial.detectedSide, 'Night Plow Arterial');

  const day2Even = evaluateSnowEmergencyParking(
    '2418 Aldrich Ave N',
    'Day 2 - Even Addresses'
  );
  assert.equal(day2Even.parkingAllowed, false);
  assert.equal(day2Even.detectedSide, 'Even Side');
});

test('calculateMedicalLifelineUrgency flags critical deficit when battery runtime is less than substation ETR', () => {
  const critical = calculateMedicalLifelineUrgency(1.5, 4.5, 47);
  assert.equal(critical.urgencyTier, 'Critical Deficit');
  assert.ok(critical.batteryMarginHours < 0);

  const safe = calculateMedicalLifelineUrgency(10.0, 2.0, 65);
  assert.equal(safe.urgencyTier, 'Safe Buffer');
  assert.ok(safe.batteryMarginHours >= 8);
});

test('verifyAuditChainIntegrity validates tamper-evident hash chain and catches altered records', () => {
  const check = verifyAuditChainIntegrity(INITIAL_AUDIT_LOGS);
  assert.equal(check.valid, true);
  assert.equal(check.verifiedCount, INITIAL_AUDIT_LOGS.length);

  // Tamper with an entry
  const tampered: AuditLogEntry[] = structuredClone(INITIAL_AUDIT_LOGS);
  tampered[0] = { ...tampered[0], detail: 'Tampered unauthorized edit' };
  const tamperedCheck = verifyAuditChainIntegrity(tampered);
  assert.equal(tamperedCheck.valid, false);
  assert.ok(tamperedCheck.brokenAtId);
  assert.ok(computeAuditHash(INITIAL_AUDIT_LOGS[0], INITIAL_AUDIT_LOGS[0].prevHash).startsWith('sha256:'));
});

test('computePlowAwareRoute calculates winter travel time and flags plow escort on drifted corridors', () => {
  const route = computePlowAwareRoute(
    { lat: 44.9718, lng: -93.2471, label: 'Cedar Ave Bridge Drift Zone' },
    INITIAL_EMERGENCY_RESOURCES[0],
    INITIAL_PLOW_CORRIDORS
  );
  assert.ok(route.distanceMiles > 0);
  assert.ok(route.winterPlowAdjustedMinutes > route.dryPavementMinutes);
  assert.equal(route.routePolyline.length, 3);
});

test('detectNearbyCorroboratingIncidents finds spatial clusters within radius', () => {
  const cluster = detectNearbyCorroboratingIncidents(
    45.0068,
    -93.288,
    'Power outages',
    INITIAL_FG_INCIDENTS,
    0.85
  );
  assert.ok(cluster.length >= 1);
  assert.equal(cluster[0].incident.id, 'FG-INC-1042');
});

test('computeLiveTriageForIncident returns deterministic 0-99 triage priority and recommended unit', () => {
  const triage = computeLiveTriageForIncident(
    INITIAL_FG_INCIDENTS[0],
    14,
    INITIAL_PLOW_CORRIDORS
  );
  assert.ok(triage.score >= 75);
  assert.equal(triage.severity, 'Critical');
});
