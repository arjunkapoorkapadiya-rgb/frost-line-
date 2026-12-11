import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  assessFrostbiteRisk,
  calculateClothingInsulationClo,
  calculateDeicerCoveragePlan,
  calculateGeneratorWattagePlan,
  calculateRoofSnowLoad,
  calculateStrandedVehicleFuelRuntime,
  calculateTriageScore,
  calculateWindChillF,
  evaluateCarbonMonoxideRisk,
  evaluateMdssTreatment,
  predictPipeFreezeRisk,
  simulateIndoorHeatLoss,
  validateIncidentReport,
} from './winterPhysics.ts';

test('calculateWindChillF follows NWS formula for sub-freezing windy conditions', () => {
  const wc = calculateWindChillF(-10, 25);
  assert.ok(wc < -30, `Expected wind chill below -30°F, got ${wc}`);
  assert.equal(calculateWindChillF(55, 20), 55);
});

test('assessFrostbiteRisk classifies extreme and guarded thresholds accurately', () => {
  const extreme = assessFrostbiteRisk(-22, 30);
  assert.equal(extreme.riskTier, 'Extreme');
  assert.equal(extreme.minutesToFrostbite, 5);

  const guarded = assessFrostbiteRisk(10, 15);
  assert.equal(guarded.riskTier, 'Guarded');
  assert.equal(guarded.minutesToFrostbite, 30);
});

test('simulateIndoorHeatLoss models faster decay in poorly insulated homes vs mitigated rooms', () => {
  const unmitigated = simulateIndoorHeatLoss({
    initialIndoorTempF: 68,
    outdoorTempF: -15,
    windSpeedMph: 25,
    insulation: 'poor',
    singleRoomSealed: false,
    windowBlanketsApplied: false,
    occupantCount: 1,
  });

  const mitigated = simulateIndoorHeatLoss({
    initialIndoorTempF: 68,
    outdoorTempF: -15,
    windSpeedMph: 25,
    insulation: 'standard',
    singleRoomSealed: true,
    windowBlanketsApplied: true,
    occupantCount: 4,
  });

  assert.ok(
    unmitigated.tempAt12HoursF < mitigated.tempAt12HoursF,
    'Mitigated room should retain significantly higher temperature at 12 hours'
  );
  assert.ok(
    unmitigated.hoursTo32F !== null &&
      mitigated.hoursTo32F !== null &&
      unmitigated.hoursTo32F < mitigated.hoursTo32F,
    'Unmitigated home should hit 32°F freeze point earlier'
  );
});

test('calculateTriageScore escalates priority for medical device dependency and unplowed roads', () => {
  const highPriority = calculateTriageScore({
    category: 'medical_life_safety',
    currentTempF: 28,
    hasMedicalDeviceDependency: true,
    hasVulnerableOccupants: true,
    snowDepthInches: 14,
    roadCleared: false,
  });

  assert.equal(highPriority.severity, 'Critical');
  assert.equal(highPriority.requiresPlowEscort, true);
  assert.equal(highPriority.recommendedUnitType, 'Heavy Plow + Paramedic Rescue');
  assert.ok(highPriority.score >= 85);
});

test('validateIncidentReport rejects empty or invalid inputs with clear field errors', () => {
  const invalid = validateIncidentReport({
    callerName: '',
    address: '12',
    sectorId: 'SECTOR-NORTH',
    category: 'grid_outage_hypothermia',
    indoorTempF: 'not-a-number',
    occupantsCount: '0',
    hasMedicalDeviceDependency: false,
    hasVulnerableOccupants: false,
    notes: '',
  });

  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.callerName);
  assert.ok(invalid.errors.address);
  assert.ok(invalid.errors.indoorTempF);
  assert.ok(invalid.errors.occupantsCount);
});

test('evaluateMdssTreatment switches from NaCl brine to MgCl2 and CaCl2 as pavement temp drops', () => {
  const mild = evaluateMdssTreatment({
    pavementTempF: 24,
    snowfallRateInPerHr: 0.5,
    windSpeedMph: 10,
    preWetLeadTimeHours: 1.5,
  });
  assert.equal(mild.recommendedAgent, 'Liquid NaCl 23% Anti-Icing Brine');

  const subZero = evaluateMdssTreatment({
    pavementTempF: -12,
    snowfallRateInPerHr: 1.8,
    windSpeedMph: 25,
    preWetLeadTimeHours: 1.0,
  });
  assert.equal(subZero.recommendedAgent, 'CaCl2 / Potassium Acetate Extreme Sub-Zero Blend');
});

test('predictPipeFreezeRisk flags critical burst risk on exterior uninsulated walls in sub-zero air', () => {
  const critical = predictPipeFreezeRisk({
    indoorTempF: 44,
    outdoorTempF: -18,
    pipeLocation: 'exterior_uninsulated',
    faucetDripActive: false,
    cabinetDoorsOpen: false,
  });
  assert.equal(critical.riskTier, 'Critical Burst Imminent');
  assert.equal(critical.recommendedDripMlPerMin, 95);
});

test('evaluateCarbonMonoxideRisk detects lethal portable generator proximity under 20 feet', () => {
  const lethal = evaluateCarbonMonoxideRisk({
    heatingSource: 'portable_generator',
    generatorSetbackFeet: 8,
    exteriorFlueClearedOfSnow: true,
    batteryCoAlarmsTested: true,
  });
  assert.equal(lethal.riskTier, 'Lethal Hazard — Evacuate Immediately');
});

test('calculateRoofSnowLoad flags overload on flat or aging roofs with wet rain-on-snow pack', () => {
  const overload = calculateRoofSnowLoad({
    snowDepthInches: 14,
    snowPackType: 'wet_rain_on_snow',
    roofStructure: 'flat_commercial_span',
  });
  assert.equal(overload.riskTier, 'Critical Structural Overload');
  assert.ok(overload.utilizationPct >= 100);
});

test('calculateStrandedVehicleFuelRuntime computes extended survival hours when cycling heater 15 min/hr', () => {
  const res = calculateStrandedVehicleFuelRuntime({
    tankCapacityGallons: 16,
    fuelLevelPct: 50,
    engineDisplacementLiters: 2.0,
    heaterCycleMinutesPerHour: 15,
    occupantCount: 2,
  });
  assert.equal(res.availableGallons, 8);
  assert.ok(res.estimatedSurvivalRuntimeHours > 40);
});

test('calculateDeicerCoveragePlan switches from rock salt to CaCl2 below 20F and MgCl2 when pet-safe', () => {
  const petSafe = calculateDeicerCoveragePlan({
    surfaceAreaSqFt: 2000,
    pavementTempF: 10,
    petAndConcreteSafe: true,
  });
  assert.ok(petSafe.recommendedCompound.includes('Magnesium Chloride'));

  const subZero = calculateDeicerCoveragePlan({
    surfaceAreaSqFt: 2000,
    pavementTempF: -5,
    petAndConcreteSafe: false,
  });
  assert.ok(subZero.recommendedCompound.includes('Calcium Chloride'));
});

test('calculateGeneratorWattagePlan flags CO distance hazard under 20ft and electrical overload', () => {
  const unsafe = calculateGeneratorWattagePlan({
    runningWattsTotal: 4200,
    largestSurgeExtraWatts: 1800,
    generatorRatedRunningWatts: 3500,
    setbackDistanceFeet: 12,
  });
  assert.equal(unsafe.isOverloaded, true);
  assert.equal(unsafe.isCoDistanceSafe, false);
});

test('calculateClothingInsulationClo increases Clo requirement in extreme wind chill', () => {
  const restingCold = calculateClothingInsulationClo({
    ambientTempF: -10,
    windSpeedMph: 25,
    activityLevel: 'resting',
  });
  const shovelingMild = calculateClothingInsulationClo({
    ambientTempF: 25,
    windSpeedMph: 10,
    activityLevel: 'heavy_shoveling',
  });
  assert.ok(restingCold.requiredCloUnits > shovelingMild.requiredCloUnits);
  assert.equal(shovelingMild.overexertionSweatWarning, true);
});

