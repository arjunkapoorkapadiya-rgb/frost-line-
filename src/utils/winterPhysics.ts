export type InsulationGrade = 'poor' | 'standard' | 'high_efficiency';

export type IncidentCategory =
  | 'medical_life_safety'
  | 'grid_outage_hypothermia'
  | 'carbon_monoxide_hazard'
  | 'stranded_motorist'
  | 'structural_snow_load';

export type SeverityTier = 'Critical' | 'Urgent' | 'Monitoring';

export interface CalculatorMethodology {
  formula: string;
  source: string;
  assumptions: string[];
  limitations: string[];
  validationLevel: 'Authoritative Formula' | 'Educational Engineering Estimate' | 'Safety Checklist Only';
}

export interface HeatLossInput {
  initialIndoorTempF: number;
  outdoorTempF: number;
  windSpeedMph: number;
  insulation: InsulationGrade;
  singleRoomSealed: boolean;
  windowBlanketsApplied: boolean;
  occupantCount: number;
}

export interface HeatLossPoint {
  hour: number;
  indoorTempF: number;
}

export interface HeatLossSimulationResult {
  effectiveTauHours: number;
  hoursTo50F: number | null;
  hoursTo32F: number | null;
  tempAt12HoursF: number;
  tempAt24HoursF: number;
  trajectory: HeatLossPoint[];
  methodology: CalculatorMethodology;
}

export interface FrostbiteAssessment {
  windChillF: number;
  riskTier: 'Low' | 'Guarded' | 'Severe' | 'Extreme';
  minutesToFrostbite: number | null;
  advisory: string;
  methodology: CalculatorMethodology;
}

export interface TriageInput {
  category: IncidentCategory;
  currentTempF: number;
  hasMedicalDeviceDependency: boolean;
  hasVulnerableOccupants: boolean;
  snowDepthInches: number;
  roadCleared: boolean;
}

export interface TriageResult {
  score: number;
  severity: SeverityTier;
  requiresPlowEscort: boolean;
  estimatedEtaMinutes: number;
  recommendedUnitType:
    | 'Heavy Plow + Paramedic Rescue'
    | 'Paramedic 4x4 Unit'
    | 'Hazmat & Fire Engine'
    | 'Community Mobile Warming Van';
  classificationMethod: 'Rule-Based Triage Heuristic (Human Review Required)';
  factors: string[];
}

export interface IncidentReportInput {
  callerName: string;
  address: string;
  sectorId: string;
  category: IncidentCategory;
  indoorTempF: string;
  occupantsCount: string;
  hasMedicalDeviceDependency: boolean;
  hasVulnerableOccupants: boolean;
  notes: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: Record<string, string>;
}

export interface MdssTreatmentInput {
  pavementTempF: number;
  snowfallRateInPerHr: number;
  windSpeedMph: number;
  preWetLeadTimeHours: number;
}

export interface MdssTreatmentRecommendation {
  recommendedAgent:
    | 'Liquid NaCl 23% Anti-Icing Brine'
    | 'Pre-Wet NaCl + MgCl2 Blend (15°F to -5°F)'
    | 'CaCl2 / Potassium Acetate Extreme Sub-Zero Blend'
    | 'Heated Abrasive Grit + Rotary Mechanical Plowing Only';
  eutecticThresholdF: number;
  applicationRateLabel: string;
  effectiveDilutionWindowHours: number;
  freezePointMarginF: number;
  projectedPassabilityGain: number;
  rationale: string;
  methodology: CalculatorMethodology;
}

export interface PipeFreezeInput {
  indoorTempF: number;
  outdoorTempF: number;
  pipeLocation: 'exterior_uninsulated' | 'crawlspace_basement' | 'interior_partition';
  faucetDripActive: boolean;
  cabinetDoorsOpen: boolean;
}

export interface PipeFreezePrediction {
  estimatedWallCavityTempF: number;
  hoursToIceNucleation: number | null;
  riskTier: 'Lower Risk (Monitor)' | 'Watch' | 'Critical Burst Imminent';
  recommendedDripMlPerMin: number;
  advisory: string;
  methodology: CalculatorMethodology;
}

export interface CarbonMonoxideInput {
  heatingSource:
    | 'portable_generator'
    | 'propane_kerosene_heater'
    | 'gas_furnace_deep_snow'
    | 'electric_only';
  generatorSetbackFeet: number;
  exteriorFlueClearedOfSnow: boolean;
  batteryCoAlarmsTested: boolean;
}

export interface CarbonMonoxideAssessment {
  riskTier:
    | 'Checklist Passed — CO Alarm Required (Not a Sensor)'
    | 'Elevated Warning'
    | 'Lethal Hazard — Evacuate Immediately';
  estimatedCoPpmCategory: string;
  requiredActions: string[];
  methodology: CalculatorMethodology;
}

export interface RoofSnowLoadInput {
  snowDepthInches: number;
  snowPackType: 'fresh_powder' | 'settled_pack' | 'wet_rain_on_snow' | 'ice_crust_layered';
  roofStructure: 'pitched_residential' | 'flat_commercial_span' | 'aging_manufactured';
}

export interface RoofSnowLoadAssessment {
  estimatedLoadPsf: number;
  designLimitPsf: number;
  utilizationPct: number;
  riskTier: 'Within Illustrative Range' | 'Caution — Consult Assessment / Rake Eaves' | 'Critical Structural Overload';
  advisory: string;
  methodology: CalculatorMethodology;
}

export interface StrandedVehicleInput {
  tankCapacityGallons: number;
  fuelLevelPct: number;
  engineDisplacementLiters: number;
  heaterCycleMinutesPerHour: number;
  occupantCount: number;
}

export interface StrandedVehicleAssessment {
  availableGallons: number;
  continuousIdleBurnGalPerHr: number;
  cycledBurnGalPerHr: number;
  /** Illustrative fuel-duration estimate only — NOT a guaranteed survival window */
  estimatedSurvivalRuntimeHours: number;
  illustrativeFuelRuntimeHours: number;
  tailpipeCheckIntervalMinutes: number;
  coSafetyMandatory: string[];
  advisory: string;
  methodology: CalculatorMethodology;
}

export interface DeicerCoverageInput {
  surfaceAreaSqFt: number;
  pavementTempF: number;
  petAndConcreteSafe: boolean;
}

export interface DeicerCoverageAssessment {
  recommendedCompound: string;
  effectiveLimitTempF: number;
  lbsPerThousandSqFt: number;
  totalPoundsRequired: number;
  bags25LbCount: number;
  advisory: string;
  methodology: CalculatorMethodology;
}

export interface GeneratorWattageInput {
  runningWattsTotal: number;
  largestSurgeExtraWatts: number;
  generatorRatedRunningWatts: number;
  setbackDistanceFeet: number;
}

export interface GeneratorWattageAssessment {
  valid: boolean;
  validationError?: string;
  totalRunningWatts: number;
  peakStartingWattsRequired: number;
  recommendedGeneratorWatts: number;
  loadUtilizationPct: number;
  isOverloaded: boolean;
  isCoDistanceSafe: boolean;
  advisory: string;
  methodology: CalculatorMethodology;
}

export interface ClothingCloInput {
  ambientTempF: number;
  windSpeedMph: number;
  activityLevel: 'resting' | 'light_walking' | 'heavy_shoveling';
}

export interface ClothingCloAssessment {
  windChillF: number;
  requiredCloUnits: number;
  recommendedLayers: string[];
  overexertionSweatWarning: boolean;
  methodology: CalculatorMethodology;
}

function assertFiniteNumber(value: number, name: string): void {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new RangeError(`${name} must be a finite number.`);
  }
}

/**
 * Computes North American National Weather Service (NWS) Wind Chill Index in °F.
 * Defined by NOAA/NWS for air temperatures <= 50°F and wind speeds > 3 mph.
 */
export function calculateWindChillF(tempF: number, windSpeedMph: number): number {
  assertFiniteNumber(tempF, 'tempF');
  assertFiniteNumber(windSpeedMph, 'windSpeedMph');
  if (windSpeedMph < 0) {
    throw new RangeError('windSpeedMph cannot be negative.');
  }
  if (tempF > 50 || windSpeedMph <= 3) {
    return Math.round(tempF * 10) / 10;
  }
  const vPow = Math.pow(windSpeedMph, 0.16);
  const wc = 35.74 + 0.6215 * tempF - 35.75 * vPow + 0.4275 * tempF * vPow;
  return Math.round(wc * 10) / 10;
}

/**
 * Assesses frostbite risk and approximate onset windows on exposed skin using NWS Wind Chill guidance.
 * Approximate onset times are population guidelines, not guaranteed individual predictions.
 */
export function assessFrostbiteRisk(tempF: number, windSpeedMph: number): FrostbiteAssessment {
  const windChillF = calculateWindChillF(tempF, windSpeedMph);
  const methodology: CalculatorMethodology = {
    formula: 'T_wc = 35.74 + 0.6215*T - 35.75*V^0.16 + 0.4275*T*V^0.16 (T <= 50°F, V > 3 mph)',
    source: 'NOAA / National Weather Service (NWS) Wind Chill Temperature Index',
    assumptions: [
      'Calm walking face height (5 ft) exposure with dry, bare facial skin.',
      'No direct solar radiation compensation.',
    ],
    limitations: [
      'Onset times are NWS population approximations, not individual medical guarantees.',
      'Wet skin, impaired circulation, age, and exhaustion accelerate frostbite and hypothermia.',
    ],
    validationLevel: 'Authoritative Formula',
  };

  if (windChillF <= -45) {
    return {
      windChillF,
      riskTier: 'Extreme',
      minutesToFrostbite: 5,
      advisory:
        'NWS Extreme tier: exposed skin may freeze in approximately 5 minutes or less. Seek heated shelter immediately and cover all exposed skin.',
      methodology,
    };
  }
  if (windChillF <= -25) {
    return {
      windChillF,
      riskTier: 'Severe',
      minutesToFrostbite: 10,
      advisory:
        'NWS Severe tier: frostbite on exposed skin can develop in roughly 10 minutes. Limit outdoor exposure and use windproof face/hand protection.',
      methodology,
    };
  }
  if (windChillF <= -5) {
    return {
      windChillF,
      riskTier: 'Guarded',
      minutesToFrostbite: 30,
      advisory:
        'NWS Guarded tier: frostbite is possible within ~30 minutes on exposed skin. Wear insulated windproof shells, mittens, and dry layers.',
      methodology,
    };
  }
  return {
    windChillF,
    riskTier: 'Low',
    minutesToFrostbite: null,
    advisory:
      'Lower immediate frostbite risk on dry skin, though hypothermia remains a serious hazard with wet clothing or prolonged cold exposure.',
    methodology,
  };
}

/**
 * Educational indoor thermal decay simulation during a heating outage using lumped-capacitance
 * Newton's Law of Cooling with wind-infiltration and room-sealing modifiers.
 * NOT a certified survival-time guarantee for any specific residence.
 */
export function simulateIndoorHeatLoss(input: HeatLossInput): HeatLossSimulationResult {
  assertFiniteNumber(input.initialIndoorTempF, 'initialIndoorTempF');
  assertFiniteNumber(input.outdoorTempF, 'outdoorTempF');
  assertFiniteNumber(input.windSpeedMph, 'windSpeedMph');
  assertFiniteNumber(input.occupantCount, 'occupantCount');

  const baseTauMap: Record<InsulationGrade, number> = {
    poor: 9.5,
    standard: 18.0,
    high_efficiency: 34.0,
  };

  let tau = baseTauMap[input.insulation];
  const windFactor = 1 / (1 + 0.011 * Math.max(0, input.windSpeedMph));
  tau *= windFactor;

  if (input.singleRoomSealed) {
    tau *= 1.38;
  }
  if (input.windowBlanketsApplied) {
    tau *= 1.22;
  }

  const occupantOffsetF = Math.min(
    8,
    Math.max(0, input.occupantCount) * (input.singleRoomSealed ? 1.4 : 0.6)
  );
  const effectiveAsymptoteF = input.outdoorTempF + occupantOffsetF;
  const effectiveTauHours = Math.round(tau * 10) / 10;
  const trajectory: HeatLossPoint[] = [];

  for (let hour = 0; hour <= 36; hour += 2) {
    const temp =
      effectiveAsymptoteF +
      (input.initialIndoorTempF - effectiveAsymptoteF) * Math.exp(-hour / effectiveTauHours);
    trajectory.push({
      hour,
      indoorTempF: Math.round(temp * 10) / 10,
    });
  }

  const solveTimeForTarget = (targetF: number): number | null => {
    if (input.initialIndoorTempF <= targetF) return 0;
    if (effectiveAsymptoteF >= targetF) return null;
    const ratio = (targetF - effectiveAsymptoteF) / (input.initialIndoorTempF - effectiveAsymptoteF);
    if (ratio <= 0 || ratio >= 1) return null;
    const hours = -effectiveTauHours * Math.log(ratio);
    return Math.round(hours * 10) / 10;
  };

  const hoursTo50F = solveTimeForTarget(50);
  const hoursTo32F = solveTimeForTarget(32);
  const pt12 = trajectory.find((p) => p.hour === 12);
  const pt24 = trajectory.find((p) => p.hour === 24);

  return {
    effectiveTauHours,
    hoursTo50F,
    hoursTo32F,
    tempAt12HoursF: pt12 ? pt12.indoorTempF : input.initialIndoorTempF,
    tempAt24HoursF: pt24 ? pt24.indoorTempF : input.initialIndoorTempF,
    trajectory,
    methodology: {
      formula: 'T(t) = T_eq + (T_0 - T_eq) * exp(-t / tau_eff)',
      source: 'Lumped-capacitance Newton Law of Cooling (Educational Building Thermal Estimate)',
      assumptions: [
        'Representative whole-house thermal time constants (poor=9.5h, standard=18h, high_efficiency=34h).',
        'Constant outdoor temperature and wind speed across the 36-hour window.',
        'Approximate sensible metabolic gain capped at +8°F in a consolidated interior room.',
      ],
      limitations: [
        'Educational modeling estimate only — not a calibrated prediction of actual household survival time.',
        'Does not model air-barrier defects, broken glazing, solar gain, thermal bridging, or radiant basement losses.',
        'Older adults, infants, and medically fragile individuals face hypothermia risk well above 50°F.',
      ],
      validationLevel: 'Educational Engineering Estimate',
    },
  };
}

/**
 * Calculates explainable, rule-based winter triage priority score (10-99) for responder review.
 * Not a statistically calibrated probability or automated dispatch authority.
 */
export function calculateTriageScore(input: TriageInput): TriageResult {
  const categoryBase: Record<IncidentCategory, number> = {
    medical_life_safety: 52,
    carbon_monoxide_hazard: 48,
    grid_outage_hypothermia: 34,
    stranded_motorist: 36,
    structural_snow_load: 30,
  };

  const factors: string[] = [`Base category (${input.category}): +${categoryBase[input.category]}`];
  let score = categoryBase[input.category];

  if (input.currentTempF <= 15) {
    score += 22;
    factors.push('Severe cold (<= 15°F): +22');
  } else if (input.currentTempF <= 32) {
    score += 16;
    factors.push('Sub-freezing (16–32°F): +16');
  } else if (input.currentTempF <= 48) {
    score += 10;
    factors.push('Cold exposure (33–48°F): +10');
  } else if (input.currentTempF <= 58) {
    score += 4;
    factors.push('Cool indoor/ambient (49–58°F): +4');
  }

  if (input.hasMedicalDeviceDependency) {
    score += 18;
    factors.push('Power-dependent medical device indicator: +18');
  }
  if (input.hasVulnerableOccupants) {
    score += 10;
    factors.push('Vulnerable occupant indicator: +10');
  }

  const requiresPlowEscort = !input.roadCleared && input.snowDepthInches >= 10;
  if (requiresPlowEscort) {
    score += 6;
    factors.push('Uncleared road with >= 10 in snow (plow escort recommended): +6');
  }

  const clampedScore = Math.max(10, Math.min(99, Math.round(score)));

  let severity: SeverityTier = 'Monitoring';
  if (clampedScore >= 75) {
    severity = 'Critical';
  } else if (clampedScore >= 50) {
    severity = 'Urgent';
  }

  const baseEta = input.roadCleared ? 8 : 14 + Math.round(Math.max(0, input.snowDepthInches) * 0.6);
  const estimatedEtaMinutes = Math.max(5, Math.min(45, baseEta));

  let recommendedUnitType: TriageResult['recommendedUnitType'] = 'Paramedic 4x4 Unit';
  if (input.category === 'carbon_monoxide_hazard' || input.category === 'structural_snow_load') {
    recommendedUnitType = 'Hazmat & Fire Engine';
  } else if (requiresPlowEscort) {
    recommendedUnitType = 'Heavy Plow + Paramedic Rescue';
  } else if (input.category === 'grid_outage_hypothermia' && severity !== 'Critical') {
    recommendedUnitType = 'Community Mobile Warming Van';
  }

  return {
    score: clampedScore,
    severity,
    requiresPlowEscort,
    estimatedEtaMinutes,
    recommendedUnitType,
    classificationMethod: 'Rule-Based Triage Heuristic (Human Review Required)',
    factors,
  };
}

/**
 * Validates emergency incident intake form without silently substituting fallback values.
 */
export function validateIncidentReport(input: IncidentReportInput): ValidationResult {
  const errors: Record<string, string> = {};

  if (!input.callerName || input.callerName.trim().length < 2) {
    errors.callerName = 'Enter caller or resident name (minimum 2 characters).';
  }

  if (!input.address || input.address.trim().length < 4) {
    errors.address = 'Provide a street address or mile-marker location.';
  }

  const parsedTemp = Number(input.indoorTempF);
  if (
    input.indoorTempF.trim() === '' ||
    Number.isNaN(parsedTemp) ||
    parsedTemp < -60 ||
    parsedTemp > 95
  ) {
    errors.indoorTempF = 'Enter a valid current temperature between -60°F and 95°F.';
  }

  const parsedOccupants = Number(input.occupantsCount);
  if (
    input.occupantsCount.trim() === '' ||
    !Number.isInteger(parsedOccupants) ||
    parsedOccupants < 1 ||
    parsedOccupants > 250
  ) {
    errors.occupantsCount = 'Enter a whole number of affected occupants (1 to 250).';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

/**
 * Pavement Freeze & Chemical De-Icing Planning Model (educational winter road-maintenance reference).
 */
export function evaluateMdssTreatment(input: MdssTreatmentInput): MdssTreatmentRecommendation {
  assertFiniteNumber(input.pavementTempF, 'pavementTempF');
  assertFiniteNumber(input.snowfallRateInPerHr, 'snowfallRateInPerHr');
  assertFiniteNumber(input.windSpeedMph, 'windSpeedMph');
  assertFiniteNumber(input.preWetLeadTimeHours, 'preWetLeadTimeHours');

  const rateFactor = Math.max(0.2, input.snowfallRateInPerHr);
  const dilutionBase = Math.max(0.8, 5.5 - rateFactor * 1.4 - Math.max(0, input.windSpeedMph) * 0.04);
  const leadBonus =
    input.preWetLeadTimeHours > 0 ? Math.min(24, Math.round(input.preWetLeadTimeHours * 8.5)) : 0;

  const methodology: CalculatorMethodology = {
    formula: 'Piecewise pavement-temperature chemical working-range thresholds with snowfall dilution adjustment',
    source: 'Clear Roads / State DOT Winter Maintenance Chemical Practical Effective Temperature Guidelines',
    assumptions: [
      'Pavement surface temperature (not air temperature) drives chemical phase behavior.',
      'Uniform spreading on plowed travel lanes without heavy standing slush.',
    ],
    limitations: [
      'Planning reference only; actual road agencies follow local environmental permits, bridge-deck restrictions, and vendor SDS rates.',
      'Dilution time varies substantially with traffic volume, solar radiation, and blowing snow.',
    ],
    validationLevel: 'Educational Engineering Estimate',
  };

  if (input.pavementTempF >= 18) {
    const rateGal = Math.round(35 + rateFactor * 15);
    return {
      recommendedAgent: 'Liquid NaCl 23% Anti-Icing Brine',
      eutecticThresholdF: 15,
      applicationRateLabel: `${rateGal} gal/lane-mile (23% NaCl solution reference)`,
      effectiveDilutionWindowHours: Math.round(dilutionBase * 10) / 10,
      freezePointMarginF: Math.round((input.pavementTempF - 15) * 10) / 10,
      projectedPassabilityGain: 14 + leadBonus,
      rationale:
        'Pavement temperature is >= 18°F, within the practical working range for 23% NaCl anti-icing brine prior to compaction.',
      methodology,
    };
  }

  if (input.pavementTempF >= -4) {
    const rateLbs = Math.round(220 + rateFactor * 85);
    return {
      recommendedAgent: 'Pre-Wet NaCl + MgCl2 Blend (15°F to -5°F)',
      eutecticThresholdF: -5,
      applicationRateLabel: `${rateLbs} lbs/lane-mile pre-wet with MgCl2 reference`,
      effectiveDilutionWindowHours: Math.round(dilutionBase * 0.85 * 10) / 10,
      freezePointMarginF: Math.round((input.pavementTempF - -5) * 10) / 10,
      projectedPassabilityGain: 22 + leadBonus,
      rationale:
        'Standard rock salt slows markedly below 15°F. Pre-wetting with MgCl2 extends practical melting performance toward -5°F and helps limit bounce/scatter.',
      methodology,
    };
  }

  if (input.pavementTempF >= -20) {
    const rateLbs = Math.round(300 + rateFactor * 110);
    return {
      recommendedAgent: 'CaCl2 / Potassium Acetate Extreme Sub-Zero Blend',
      eutecticThresholdF: -20,
      applicationRateLabel: `${rateLbs} lbs/lane-mile CaCl2 / acetate reference`,
      effectiveDilutionWindowHours: Math.round(dilutionBase * 0.7 * 10) / 10,
      freezePointMarginF: Math.round((input.pavementTempF - -20) * 10) / 10,
      projectedPassabilityGain: 26 + leadBonus,
      rationale:
        'Between -4°F and -20°F, exothermic CaCl2 or potassium acetate is typically required when chemical de-icing is permitted; confirm local bridge and watershed rules.',
      methodology,
    };
  }

  return {
    recommendedAgent: 'Heated Abrasive Grit + Rotary Mechanical Plowing Only',
    eutecticThresholdF: -22,
    applicationRateLabel: '500 lbs/lane-mile traction grit aggregate (No Chlorides)',
    effectiveDilutionWindowHours: 1.5,
    freezePointMarginF: Math.round((input.pavementTempF - -22) * 10) / 10,
    projectedPassabilityGain: 18,
    rationale:
      'Below -20°F, chloride de-icers risk refreezing into slick glaze. Prioritize mechanical plowing and traction grit.',
    methodology,
  };
}

/**
 * Estimates residential wall-cavity temperature and freeze-risk tier during heating outages.
 * Approximate heuristic — cannot account for hidden air leaks or pipe material differences.
 */
export function predictPipeFreezeRisk(input: PipeFreezeInput): PipeFreezePrediction {
  assertFiniteNumber(input.indoorTempF, 'indoorTempF');
  assertFiniteNumber(input.outdoorTempF, 'outdoorTempF');

  const outdoorWeightMap: Record<PipeFreezeInput['pipeLocation'], number> = {
    exterior_uninsulated: 0.46,
    crawlspace_basement: 0.32,
    interior_partition: 0.14,
  };

  let outdoorWeight = outdoorWeightMap[input.pipeLocation];
  if (input.cabinetDoorsOpen && input.pipeLocation === 'exterior_uninsulated') {
    outdoorWeight -= 0.11;
  }

  const cavityTemp =
    input.indoorTempF * (1 - outdoorWeight) + input.outdoorTempF * outdoorWeight;
  const estimatedWallCavityTempF = Math.round(cavityTemp * 10) / 10;

  const methodology: CalculatorMethodology = {
    formula: 'T_cavity = T_in * (1 - w_out) + T_out * w_out (linear wall-cavity gradient heuristic)',
    source: 'Building Research Council / Red Cross Winter Plumbing Freeze Prevention Guidance',
    assumptions: [
      'Linear steady-state temperature interpolation across wall cavity.',
      'Does not model localized cold air infiltration around penetrations or unheated rim joists.',
    ],
    limitations: [
      'Estimated freeze hours and drip rates are approximate planning guides, not guaranteed freeze times.',
      'Pipes near drafts or exterior sill plates can freeze faster than cavity averages indicate; shutting off and draining lines is the only guaranteed freeze prevention during prolonged sub-freezing outages.',
    ],
    validationLevel: 'Educational Engineering Estimate',
  };

  if (estimatedWallCavityTempF > 36) {
    return {
      estimatedWallCavityTempF,
      hoursToIceNucleation: null,
      riskTier: 'Lower Risk (Monitor)',
      recommendedDripMlPerMin: 0,
      advisory:
        'Estimated cavity temperature is above 36°F. Monitor if outdoor temps drop or indoor heating fails; open exterior-wall cabinet doors below 52°F.',
      methodology,
    };
  }

  const deltaBelow36 = Math.max(0.5, 36 - estimatedWallCavityTempF);
  let hoursToNucleation = Math.max(0.5, Math.round((14 / deltaBelow36) * 10) / 10);
  if (input.faucetDripActive) {
    hoursToNucleation = Math.round(hoursToNucleation * 2.4 * 10) / 10;
  }

  if (estimatedWallCavityTempF <= 28) {
    return {
      estimatedWallCavityTempF,
      hoursToIceNucleation: hoursToNucleation,
      riskTier: 'Critical Burst Imminent',
      recommendedDripMlPerMin: 95,
      advisory:
        'Estimated wall cavity is at or below 28°F. Maintain a steady trickle on the furthest faucet (relief prevents pressure burst) or shut off the main water valve and drain lines.',
      methodology,
    };
  }

  return {
    estimatedWallCavityTempF,
    hoursToIceNucleation: hoursToNucleation,
    riskTier: 'Watch',
    recommendedDripMlPerMin: 45,
    advisory:
      'Exterior-wall plumbing may approach freezing. Open under-sink cabinets to warm air and run a slow steady drip on vulnerable lines.',
    methodology,
  };
}

/**
 * Authoritative Carbon Monoxide (CO) Safety Checklist.
 * NEVER estimates ambient CO ppm or declares indoor air "safe" — a web calculator is NOT a CO sensor.
 */
export function evaluateCarbonMonoxideRisk(
  input: CarbonMonoxideInput
): CarbonMonoxideAssessment {
  assertFiniteNumber(input.generatorSetbackFeet, 'generatorSetbackFeet');
  const actions: string[] = [];

  const methodology: CalculatorMethodology = {
    formula: 'Authoritative life-safety checklist (CDC / CPSC / NFPA 720 portable generator & combustion rules)',
    source: 'CDC & U.S. Consumer Product Safety Commission (CPSC) Carbon Monoxide & Generator Safety Guidance',
    assumptions: [
      'Evaluates self-reported equipment configuration only.',
      'Software has ZERO access to an actual electrochemical CO sensor.',
    ],
    limitations: [
      'This tool CANNOT measure Carbon Monoxide levels and CANNOT declare any indoor space safe.',
      'Never run a portable generator indoors, in a garage, basement, carport, or within 20 feet of doors, windows, or vents — even with windows open.',
      'If a CO alarm sounds or anyone feels dizzy, nauseous, or fatigued, evacuate to fresh air immediately and call emergency services.',
    ],
    validationLevel: 'Safety Checklist Only',
  };

  if (input.heatingSource === 'portable_generator' && input.generatorSetbackFeet < 20) {
    actions.push(
      'STOP GENERATOR IMMEDIATELY: CPSC/CDC guidelines require portable generators to operate strictly outdoors at least 20 feet away from doors, windows, vents, and garages, with exhaust pointed away.'
    );
    actions.push(
      'Opening windows or doors does NOT make an indoor or under-20-foot generator setup safe. Evacuate to fresh air immediately if anyone feels unwell.'
    );
    return {
      riskTier: 'Lethal Hazard — Evacuate Immediately',
      estimatedCoPpmCategory:
        'Not Measurable Without CO Sensor — Severe Lethal Infiltration Risk (< 20 ft Setback)',
      requiredActions: actions,
      methodology,
    };
  }

  if (!input.exteriorFlueClearedOfSnow && input.heatingSource === 'gas_furnace_deep_snow') {
    actions.push(
      'CLEAR EXTERIOR EXHAUST VENT NOW: Drifted snow blocking side-wall furnace or water-heater flues can force lethal CO back into living spaces.'
    );
  }

  if (input.heatingSource === 'propane_kerosene_heater') {
    actions.push(
      'NEVER use gas ovens, camp stoves, charcoal grills, or outdoor-rated propane/kerosene heaters indoors. Opening a window does NOT make unvented outdoor combustion appliances safe.'
    );
    actions.push(
      'Only use indoor-certified heating equipment strictly per manufacturer instructions alongside working battery-backed UL-2034 CO alarms.'
    );
  }

  if (!input.batteryCoAlarmsTested) {
    actions.push(
      'Install and test battery-backed UL-2034 Carbon Monoxide alarms on every level and outside sleeping areas before relying on any fuel-burning heat or backup power.'
    );
  }

  if (actions.length > 0) {
    return {
      riskTier: 'Elevated Warning',
      estimatedCoPpmCategory:
        'Not Measurable Without CO Sensor — Active Safety Violation(s) Detected',
      requiredActions: actions,
      methodology,
    };
  }

  return {
    riskTier: 'Checklist Passed — CO Alarm Required (Not a Sensor)',
    estimatedCoPpmCategory:
      'CO Concentration Unknown (No Physical Sensor) — Rely Only on Working UL-2034 CO Alarms',
    requiredActions: [
      'Reported setup meets basic checklist items (20+ ft outdoor setback, clear exterior flues, tested battery CO alarms).',
      'IMPORTANT: Software cannot detect invisible Carbon Monoxide. Keep battery-backed UL-2034 CO alarms active on every level and evacuate immediately if an alarm sounds.',
    ],
    methodology,
  };
}

/**
 * Estimates indicative roof snow load in lbs/sq ft (psf) against illustrative reference thresholds.
 * Explicitly does NOT certify structural safety or replace a licensed structural engineer.
 */
export function calculateRoofSnowLoad(input: RoofSnowLoadInput): RoofSnowLoadAssessment {
  assertFiniteNumber(input.snowDepthInches, 'snowDepthInches');

  const psfPerInchMap: Record<RoofSnowLoadInput['snowPackType'], number> = {
    fresh_powder: 0.65,
    settled_pack: 1.45,
    wet_rain_on_snow: 2.35,
    ice_crust_layered: 3.1,
  };

  // Illustrative reference baselines only — actual local building code design loads vary widely (15–100+ psf)
  const limitMap: Record<RoofSnowLoadInput['roofStructure'], number> = {
    pitched_residential: 40,
    flat_commercial_span: 30,
    aging_manufactured: 20,
  };

  const estimatedLoadPsf =
    Math.round(Math.max(0, input.snowDepthInches) * psfPerInchMap[input.snowPackType] * 10) / 10;
  const designLimitPsf = limitMap[input.roofStructure];
  const utilizationPct = Math.round((estimatedLoadPsf / designLimitPsf) * 100);

  const methodology: CalculatorMethodology = {
    formula: 'Load_psf = SnowDepth_in * Density_psf_per_in; Utilization = Load_psf / IllustrativeRef_psf',
    source: 'FEMA Snow Load Safety Guide / ASCE 7 Indicative Snow Density Ranges',
    assumptions: [
      'Uniform snow depth across the roof plane using representative bulk snow densities (0.65–3.1 psf/in).',
      'Illustrative reference baselines (20 / 30 / 40 psf) are NOT your specific structure’s engineered load rating.',
    ],
    limitations: [
      'Does NOT certify structural integrity or replace inspection by a licensed structural engineer.',
      'Asymmetric wind drifting, roof valleys, ice dams, prior roof damage, and local building codes dramatically alter real collapse risk.',
      'Evacuate immediately if you observe sagging ceilings, new cracks, popping noises, or sticking doors/windows.',
    ],
    validationLevel: 'Educational Engineering Estimate',
  };

  if (utilizationPct >= 90) {
    return {
      estimatedLoadPsf,
      designLimitPsf,
      utilizationPct,
      riskTier: 'Critical Structural Overload',
      advisory:
        'Estimated load meets or exceeds 90% of the illustrative reference baseline. Evacuate if creaking, sagging, or door-binding occurs and arrange qualified professional snow removal or structural assessment.',
      methodology,
    };
  }

  if (utilizationPct >= 65) {
    return {
      estimatedLoadPsf,
      designLimitPsf,
      utilizationPct,
      riskTier: 'Caution — Consult Assessment / Rake Eaves',
      advisory:
        'Elevated estimated roof load relative to illustrative reference range. If safe from ground level, rake lower eaves to reduce drift/ice-dam weight and consult a qualified professional if rain-on-snow is forecast.',
      methodology,
    };
  }

  return {
    estimatedLoadPsf,
    designLimitPsf,
    utilizationPct,
    riskTier: 'Within Illustrative Range',
    advisory:
      'Estimated load is below the illustrative reference baseline, though this does not certify structural integrity. Re-evaluate immediately if freezing rain or heavy drifting occurs.',
    methodology,
  };
}

/**
 * Computes an illustrative stranded-vehicle fuel-burn estimate while centering CO/tailpipe life safety.
 * Explicitly distinguishes fuel math from guaranteed survival time.
 */
export function calculateStrandedVehicleFuelRuntime(
  input: StrandedVehicleInput
): StrandedVehicleAssessment {
  assertFiniteNumber(input.tankCapacityGallons, 'tankCapacityGallons');
  assertFiniteNumber(input.fuelLevelPct, 'fuelLevelPct');
  assertFiniteNumber(input.engineDisplacementLiters, 'engineDisplacementLiters');
  assertFiniteNumber(input.heaterCycleMinutesPerHour, 'heaterCycleMinutesPerHour');

  const availableGallons =
    Math.round(
      Math.max(0, input.tankCapacityGallons) *
        (Math.min(100, Math.max(0, input.fuelLevelPct)) / 100) *
        100
    ) / 100;
  const continuousIdleBurnGalPerHr =
    Math.round(Math.max(0.25, input.engineDisplacementLiters * 0.17) * 100) / 100;
  const dutyCycle = Math.min(60, Math.max(5, input.heaterCycleMinutesPerHour)) / 60;
  const cycledBurnGalPerHr = Math.round(continuousIdleBurnGalPerHr * dutyCycle * 100) / 100;
  const illustrativeFuelRuntimeHours =
    cycledBurnGalPerHr > 0 ? Math.round((availableGallons / cycledBurnGalPerHr) * 10) / 10 : 0;

  const coSafetyMandatory = [
    'CLEAR EXHAUST TAILPIPE FIRST: Never run the engine until you verify the tailpipe is completely clear of snowdrifts and ice.',
    'CRACK A DOWNWIND WINDOW slightly whenever running the engine to reduce Carbon Monoxide accumulation risk.',
    'NEVER run an engine inside an enclosed snowbank, garage, or if exhaust smells enter the cabin; turn off engine immediately if drowsy or nauseous.',
  ];

  return {
    availableGallons,
    continuousIdleBurnGalPerHr,
    cycledBurnGalPerHr,
    estimatedSurvivalRuntimeHours: illustrativeFuelRuntimeHours,
    illustrativeFuelRuntimeHours,
    tailpipeCheckIntervalMinutes: 30,
    coSafetyMandatory,
    advisory:
      illustrativeFuelRuntimeHours < 6
        ? 'Illustrative fuel estimate is under 6 hours: prioritize dry blankets/layers, inspect the exhaust tailpipe for snow blockage before EVERY short heater cycle (~10 min/hr), and remain inside the vehicle unless shelter is visible nearby.'
        : 'Illustrative fuel-only estimate — NOT a guaranteed survival window. Carbon monoxide from a snow-blocked tailpipe can be fatal in minutes; verify tailpipe clearance every 30 minutes and crack a downwind window slightly.',
    methodology: {
      formula: 'IdleBurn_gph ≈ max(0.25, Displacement_L * 0.17); FuelHours = AvailableGal / (IdleBurn_gph * DutyCycle)',
      source: 'Argonne National Laboratory Idling Fuel Rule-of-Thumb + Ready.gov / NWS Stranded Motorist CO Guidance',
      assumptions: [
        'Typical gasoline engine warm-idle fuel consumption (~0.17 gal/hr per liter of displacement).',
        'Does not model cold-start enrichment, diesel/hybrid/EV architectures, electrical load, or fuel gauge inaccuracy.',
      ],
      limitations: [
        'Illustrative fuel duration ONLY — does NOT guarantee safe cabin temperatures or occupant survival.',
        'Carbon monoxide poisoning from snow-blocked tailpipes is an immediate life-safety hazard regardless of remaining fuel.',
      ],
      validationLevel: 'Educational Engineering Estimate',
    },
  };
}

/**
 * Recommends de-icing compound category and approximate coverage poundage.
 * Avoids blanket safety guarantees — directs users to manufacturer labels and environmental precautions.
 */
export function calculateDeicerCoveragePlan(
  input: DeicerCoverageInput
): DeicerCoverageAssessment {
  assertFiniteNumber(input.surfaceAreaSqFt, 'surfaceAreaSqFt');
  assertFiniteNumber(input.pavementTempF, 'pavementTempF');

  const areaThousands = Math.max(0.1, input.surfaceAreaSqFt / 1000);
  const methodology: CalculatorMethodology = {
    formula: 'TotalLbs = (Area_sqft / 1000) * ReferenceRate_lbs_per_1000sqft',
    source: 'University of Minnesota Extension / Chloride & Alternative De-Icer Practical Application Guidance',
    assumptions: [
      'Snow has been mechanically shoveled prior to de-icer application.',
      'Reference rates assume thin glaze/residual ice rather than deep packed snow.',
    ],
    limitations: [
      'No chemical de-icer is universally harmless to all pets, vegetation, or uncured concrete (< 1 year old); always follow the specific product label and wipe pet paws after walks.',
      'Excess chloride pollutes groundwater and freshwater streams; shovel first and use traction sand below effective melting temperatures.',
    ],
    validationLevel: 'Educational Engineering Estimate',
  };

  if (input.petAndConcreteSafe) {
    const lbsPerK = input.pavementTempF < 15 ? 7.5 : 5.0;
    const totalPoundsRequired = Math.round(areaThousands * lbsPerK * 10) / 10;
    return {
      recommendedCompound:
        'Magnesium Chloride Hexahydrate (Lower-Corrosivity Option — Verify Product Label)',
      effectiveLimitTempF: -5,
      lbsPerThousandSqFt: lbsPerK,
      totalPoundsRequired,
      bags25LbCount: Math.max(1, Math.ceil(totalPoundsRequired / 25)),
      advisory:
        'Generally lower corrosivity than rock salt on cured concrete down to ~-5°F, but check manufacturer instructions, avoid uncured concrete (< 1 yr), wipe pet paws after contact, and switch to traction sand below -5°F.',
      methodology,
    };
  }

  if (input.pavementTempF >= 20) {
    const lbsPerK = 4.0;
    const totalPoundsRequired = Math.round(areaThousands * lbsPerK * 10) / 10;
    return {
      recommendedCompound: 'Standard Rock Salt (Sodium Chloride NaCl)',
      effectiveLimitTempF: 20,
      lbsPerThousandSqFt: lbsPerK,
      totalPoundsRequired,
      bags25LbCount: Math.max(1, Math.ceil(totalPoundsRequired / 25)),
      advisory:
        'Pavement is >= 20°F where NaCl remains effective. Shovel snow first, apply sparingly per label to protect concrete and waterways, and keep away from pet paws.',
      methodology,
    };
  }

  const lbsPerK = 3.5;
  const totalPoundsRequired = Math.round(areaThousands * lbsPerK * 10) / 10;
  return {
    recommendedCompound: 'Calcium Chloride (CaCl₂) Flakes / Pellets',
    effectiveLimitTempF: -25,
    lbsPerThousandSqFt: lbsPerK,
    totalPoundsRequired,
    bags25LbCount: Math.max(1, Math.ceil(totalPoundsRequired / 25)),
    advisory:
      'Rock salt loses effectiveness below ~15–20°F. CaCl₂ works at lower temperatures (check product label), but can irritate skin/paws and damage fragile concrete; apply sparingly and use traction grit where needed.',
    methodology,
  };
}

/**
 * Evaluates portable generator electrical sizing and 20-foot outdoor CO setback rule.
 * Strictly validates inputs rather than silently clamping invalid rated capacities.
 */
export function calculateGeneratorWattagePlan(
  input: GeneratorWattageInput
): GeneratorWattageAssessment {
  const methodology: CalculatorMethodology = {
    formula: 'PeakSurgeW = RunningW + LargestMotorSurgeW; RecommendedW = ceil(PeakSurgeW * 1.15 / 100) * 100',
    source: 'CPSC Portable Generator Safety Guidelines & NEC Appliance Starting-Load Sizing Practice',
    assumptions: [
      'Only one largest inductive motor starts simultaneously; resistive + motor loads use nameplate running watts.',
      'Assumes unity-to-0.85 power factor margin built into the 15% sizing buffer; verify generator surge rating.',
    ],
    limitations: [
      'Always connect generators via a licensed transfer switch or heavy-duty outdoor GFCI cords — NEVER backfeed into a wall outlet.',
      '20-foot outdoor setback reduces CO infiltration risk but does not replace working UL-2034 indoor CO alarms.',
    ],
    validationLevel: 'Educational Engineering Estimate',
  };

  if (
    !Number.isFinite(input.runningWattsTotal) ||
    !Number.isFinite(input.largestSurgeExtraWatts) ||
    !Number.isFinite(input.generatorRatedRunningWatts) ||
    !Number.isFinite(input.setbackDistanceFeet) ||
    input.runningWattsTotal < 0 ||
    input.largestSurgeExtraWatts < 0 ||
    input.generatorRatedRunningWatts <= 0 ||
    input.setbackDistanceFeet < 0
  ) {
    return {
      valid: false,
      validationError:
        'Invalid generator parameters: rated running watts must be > 0 and loads/setback distance must be non-negative finite numbers.',
      totalRunningWatts: 0,
      peakStartingWattsRequired: 0,
      recommendedGeneratorWatts: 0,
      loadUtilizationPct: 0,
      isOverloaded: true,
      isCoDistanceSafe: false,
      advisory:
        'Enter valid non-negative wattage/distance values and a positive generator rated capacity (> 0 W).',
      methodology,
    };
  }

  const totalRunningWatts = Math.round(input.runningWattsTotal);
  const peakStartingWattsRequired = Math.round(totalRunningWatts + input.largestSurgeExtraWatts);
  const recommendedGeneratorWatts = Math.ceil((peakStartingWattsRequired * 1.15) / 100) * 100;
  const rated = input.generatorRatedRunningWatts;
  const loadUtilizationPct = Math.round((totalRunningWatts / rated) * 100);
  const isOverloaded = totalRunningWatts > rated || peakStartingWattsRequired > rated * 1.25;
  const isCoDistanceSafe = input.setbackDistanceFeet >= 20;

  let advisory =
    'Electrical load is within rated capacity and setback meets the >= 20-foot outdoor guideline. Use a transfer switch or outdoor GFCI cords and keep battery CO alarms active indoors.';
  if (!isCoDistanceSafe) {
    advisory =
      'DANGER: Generator setback is under 20 feet. Relocate at least 20 feet outdoors away from doors, windows, garages, and vents with exhaust pointed away.';
  } else if (isOverloaded) {
    advisory =
      'ELECTRICAL OVERLOAD: Stagger motor-driven appliances (furnace blower, refrigerator, sump pump) or select a higher-capacity generator.';
  }

  return {
    valid: true,
    totalRunningWatts,
    peakStartingWattsRequired,
    recommendedGeneratorWatts,
    loadUtilizationPct,
    isOverloaded,
    isCoDistanceSafe,
    advisory,
    methodology,
  };
}

/**
 * Computes indicative clothing thermal insulation (Clo value) and layering guidance inspired by ISO 11079 IREQ.
 */
export function calculateClothingInsulationClo(
  input: ClothingCloInput
): ClothingCloAssessment {
  const windChillF = calculateWindChillF(input.ambientTempF, input.windSpeedMph);
  const metFactor =
    input.activityLevel === 'heavy_shoveling'
      ? 3.2
      : input.activityLevel === 'light_walking'
      ? 1.9
      : 1.1;

  const tempDeltaFrom68 = Math.max(0, 68 - windChillF);
  const requiredCloUnits =
    Math.round(Math.max(0.8, (tempDeltaFrom68 / 18) * (2.1 / metFactor)) * 10) / 10;

  const layers: string[] = [
    'Moisture-wicking merino wool or synthetic thermal base layer (avoid cotton)',
  ];
  if (requiredCloUnits >= 1.6) {
    layers.push('Insulating fleece or down mid-layer to trap warm air');
  }
  if (requiredCloUnits >= 2.2 || input.windSpeedMph >= 15) {
    layers.push('Windproof & waterproof breathable outer shell parka + insulated trousers');
  }
  if (windChillF <= 15) {
    layers.push('Insulated mittens, wool balaclava/hat, and insulated waterproof boots');
  }

  return {
    windChillF,
    requiredCloUnits,
    recommendedLayers: layers,
    overexertionSweatWarning: input.activityLevel === 'heavy_shoveling',
    methodology: {
      formula: 'Clo_est = max(0.8, ((68 - T_wc) / 18) * (2.1 / MetFactor))',
      source: 'Simplified clothing-insulation heuristic inspired by ISO 11079 (IREQ) cold-stress concepts',
      assumptions: [
        'Dry garments with representative metabolic rate tiers (resting=1.1, walking=1.9, shoveling=3.2).',
      ],
      limitations: [
        'Simplified educational estimate, not full ISO 11079 iterative heat-balance solver.',
        'Wet garments, sweat accumulation, and individual cardiovascular health significantly alter safe outdoor exposure.',
      ],
      validationLevel: 'Educational Engineering Estimate',
    },
  };
}
