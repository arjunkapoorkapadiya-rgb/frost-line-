export type InsulationGrade = 'poor' | 'standard' | 'high_efficiency';

export type IncidentCategory =
  | 'medical_life_safety'
  | 'grid_outage_hypothermia'
  | 'carbon_monoxide_hazard'
  | 'stranded_motorist'
  | 'structural_snow_load';

export type SeverityTier = 'Critical' | 'Urgent' | 'Monitoring';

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
}

export interface FrostbiteAssessment {
  windChillF: number;
  riskTier: 'Low' | 'Guarded' | 'Severe' | 'Extreme';
  minutesToFrostbite: number | null;
  advisory: string;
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
  riskTier: 'Safe' | 'Watch' | 'Critical Burst Imminent';
  recommendedDripMlPerMin: number;
  advisory: string;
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
  riskTier: 'Safe' | 'Elevated Warning' | 'Lethal Hazard — Evacuate Immediately';
  estimatedCoPpmCategory: string;
  requiredActions: string[];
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
  riskTier: 'Nominal' | 'Caution — Rake Eaves' | 'Critical Structural Overload';
  advisory: string;
}

/**
 * Computes North American National Weather Service (NWS) Wind Chill Index in °F.
 */
export function calculateWindChillF(tempF: number, windSpeedMph: number): number {
  if (tempF > 50 || windSpeedMph <= 3) {
    return Math.round(tempF * 10) / 10;
  }
  const vPow = Math.pow(windSpeedMph, 0.16);
  const wc = 35.74 + 0.6215 * tempF - 35.75 * vPow + 0.4275 * tempF * vPow;
  return Math.round(wc * 10) / 10;
}

/**
 * Assesses frostbite risk and time-to-frostbite on exposed skin from air temp and wind speed.
 */
export function assessFrostbiteRisk(tempF: number, windSpeedMph: number): FrostbiteAssessment {
  const windChillF = calculateWindChillF(tempF, windSpeedMph);

  if (windChillF <= -45) {
    return {
      windChillF,
      riskTier: 'Extreme',
      minutesToFrostbite: 5,
      advisory:
        'Exposed skin freezes in under 5 minutes. Immediate shelter and full thermal face protection mandatory.',
    };
  }
  if (windChillF <= -25) {
    return {
      windChillF,
      riskTier: 'Severe',
      minutesToFrostbite: 10,
      advisory:
        'Frostbite occurs in 10 minutes on exposed skin. Limit outdoor responder rotation to 15-minute intervals.',
    };
  }
  if (windChillF <= -5) {
    return {
      windChillF,
      riskTier: 'Guarded',
      minutesToFrostbite: 30,
      advisory:
        'Frostbite possible within 30 minutes. Wear insulated outer shells, mittens, and waterproof boots.',
    };
  }
  return {
    windChillF,
    riskTier: 'Low',
    minutesToFrostbite: null,
    advisory:
      'Low immediate frostbite risk, though hypothermia remains possible with wet clothing or prolonged exposure.',
  };
}

/**
 * Simulates indoor thermal decay following a winter power outage using Newton's Law of Cooling
 * with wind infiltration and resident mitigation modifiers.
 */
export function simulateIndoorHeatLoss(input: HeatLossInput): HeatLossSimulationResult {
  const baseTauMap: Record<InsulationGrade, number> = {
    poor: 9.5,
    standard: 18.0,
    high_efficiency: 34.0,
  };

  let tau = baseTauMap[input.insulation];

  // Wind infiltration accelerates heat loss through envelope leaks
  const windFactor = 1 / (1 + 0.011 * Math.max(0, input.windSpeedMph));
  tau *= windFactor;

  // Mitigation: consolidating into one sealed interior room & hanging window blankets
  if (input.singleRoomSealed) {
    tau *= 1.38;
  }
  if (input.windowBlanketsApplied) {
    tau *= 1.22;
  }

  // Metabolic body heat offset (~340 BTU/hr per person raises equilibrium floor slightly in sealed spaces)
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
  };
}

/**
 * Calculates deterministic First-Responder Winter Triage Priority Score (0-100),
 * determines whether a heavy snowplow escort is required, and recommends unit assignment.
 */
export function calculateTriageScore(input: TriageInput): TriageResult {
  const categoryBase: Record<IncidentCategory, number> = {
    medical_life_safety: 52,
    carbon_monoxide_hazard: 48,
    grid_outage_hypothermia: 34,
    stranded_motorist: 36,
    structural_snow_load: 30,
  };

  let score = categoryBase[input.category];

  // Temperature penalty
  if (input.currentTempF <= 15) {
    score += 22;
  } else if (input.currentTempF <= 32) {
    score += 16;
  } else if (input.currentTempF <= 48) {
    score += 10;
  } else if (input.currentTempF <= 58) {
    score += 4;
  }

  if (input.hasMedicalDeviceDependency) {
    score += 18;
  }
  if (input.hasVulnerableOccupants) {
    score += 10;
  }

  const requiresPlowEscort = !input.roadCleared && input.snowDepthInches >= 10;
  if (requiresPlowEscort) {
    score += 6;
  }

  const clampedScore = Math.max(10, Math.min(99, Math.round(score)));

  let severity: SeverityTier = 'Monitoring';
  if (clampedScore >= 75) {
    severity = 'Critical';
  } else if (clampedScore >= 50) {
    severity = 'Urgent';
  }

  const baseEta = input.roadCleared ? 8 : 14 + Math.round(input.snowDepthInches * 0.6);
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
 * FHWA MDSS (Maintenance Decision Support System) Pavement Freeze & Chemical Dilution Model.
 * Prescribes optimal de-icing agent, application rate, dilution window, and pre-wetting passability gain.
 */
export function evaluateMdssTreatment(input: MdssTreatmentInput): MdssTreatmentRecommendation {
  const rateFactor = Math.max(0.2, input.snowfallRateInPerHr);
  const dilutionBase = Math.max(0.8, 5.5 - rateFactor * 1.4 - input.windSpeedMph * 0.04);
  const leadBonus = input.preWetLeadTimeHours > 0 ? Math.min(24, Math.round(input.preWetLeadTimeHours * 8.5)) : 0;

  if (input.pavementTempF >= 18) {
    const rateGal = Math.round(35 + rateFactor * 15);
    return {
      recommendedAgent: 'Liquid NaCl 23% Anti-Icing Brine',
      eutecticThresholdF: 15,
      applicationRateLabel: `${rateGal} gal/lane-mile (23% NaCl solution)`,
      effectiveDilutionWindowHours: Math.round(dilutionBase * 10) / 10,
      freezePointMarginF: Math.round((input.pavementTempF - 15) * 10) / 10,
      projectedPassabilityGain: 14 + leadBonus,
      rationale:
        'Pavement temperature is above 18°F where standard 23% NaCl brine prevents ice bond formation at lowest chemical cost.',
    };
  }

  if (input.pavementTempF >= -4) {
    const rateLbs = Math.round(220 + rateFactor * 85);
    return {
      recommendedAgent: 'Pre-Wet NaCl + MgCl2 Blend (15°F to -5°F)',
      eutecticThresholdF: -5,
      applicationRateLabel: `${rateLbs} lbs/lane-mile pre-wet with 10 gal/ton MgCl2`,
      effectiveDilutionWindowHours: Math.round((dilutionBase * 0.85) * 10) / 10,
      freezePointMarginF: Math.round((input.pavementTempF - -5) * 10) / 10,
      projectedPassabilityGain: 22 + leadBonus,
      rationale:
        'Standard rock salt stalls below 15°F. Exothermic MgCl2 pre-wetting lowers working freeze threshold to -5°F and reduces bounce/scatter by 30%.',
    };
  }

  if (input.pavementTempF >= -20) {
    const rateLbs = Math.round(300 + rateFactor * 110);
    return {
      recommendedAgent: 'CaCl2 / Potassium Acetate Extreme Sub-Zero Blend',
      eutecticThresholdF: -20,
      applicationRateLabel: `${rateLbs} lbs/lane-mile CaCl2 flake + acetate enhancer`,
      effectiveDilutionWindowHours: Math.round((dilutionBase * 0.7) * 10) / 10,
      freezePointMarginF: Math.round((input.pavementTempF - -20) * 10) / 10,
      projectedPassabilityGain: 26 + leadBonus,
      rationale:
        'Extreme sub-zero pavement (-4°F to -20°F) requires endothermic-resistant Calcium Chloride / Potassium Acetate to break packed ice.',
    };
  }

  return {
    recommendedAgent: 'Heated Abrasive Grit + Rotary Mechanical Plowing Only',
    eutecticThresholdF: -22,
    applicationRateLabel: '500 lbs/lane-mile heated sand/grit aggregate (No Chlorides)',
    effectiveDilutionWindowHours: 1.5,
    freezePointMarginF: Math.round((input.pavementTempF - -22) * 10) / 10,
    projectedPassabilityGain: 18,
    rationale:
      'Below -20°F, chloride chemicals can refreeze into a slick glaze on warming. Use mechanical carbide scarifiers and heated traction grit only.',
  };
}

/**
 * Predicts residential pipe-freeze countdown and required faucet drip flow rate during heating outages.
 */
export function predictPipeFreezeRisk(input: PipeFreezeInput): PipeFreezePrediction {
  // Wall cavity temperature sits between indoor and outdoor depending on pipe placement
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

  // Pressurized residential copper/PEX nucleates ice damage around 28°F cavity temp
  if (estimatedWallCavityTempF > 36) {
    return {
      estimatedWallCavityTempF,
      hoursToIceNucleation: null,
      riskTier: 'Safe',
      recommendedDripMlPerMin: 0,
      advisory:
        'Wall cavity temperature remains above freezing threshold. Keep under-sink cabinet doors open if indoor heat falls below 52°F.',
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
        'Pipe cavity is at or below 28°F ice-expansion point. Maintain 95 mL/min continuous faucet stream (pencil-lead width) or shut main water valve and drain lines.',
    };
  }

  return {
    estimatedWallCavityTempF,
    hoursToIceNucleation: hoursToNucleation,
    riskTier: 'Watch',
    recommendedDripMlPerMin: 45,
    advisory:
      'Exterior wall plumbing approaching freezing. Open all under-sink cabinets and maintain a 45 mL/min steady faucet drip.',
  };
}

/**
 * Evaluates Carbon Monoxide (CO) poisoning risk during winter power outages.
 */
export function evaluateCarbonMonoxideRisk(
  input: CarbonMonoxideInput
): CarbonMonoxideAssessment {
  const actions: string[] = [];

  if (input.heatingSource === 'portable_generator' && input.generatorSetbackFeet < 20) {
    actions.push(
      'STOP GENERATOR IMMEDIATELY: Portable generators must be placed at least 20 feet outdoors away from windows, doors, and intake vents.'
    );
    actions.push(
      'Evacuate occupants to fresh air immediately and seek emergency medical attention if headache, dizziness, or nausea occurs.'
    );
    return {
      riskTier: 'Lethal Hazard — Evacuate Immediately',
      estimatedCoPpmCategory: '> 400 PPM Potential Indoor Infiltration (Life-Threatening in < 2 hrs)',
      requiredActions: actions,
    };
  }

  if (!input.exteriorFlueClearedOfSnow && input.heatingSource === 'gas_furnace_deep_snow') {
    actions.push(
      'CLEAR EXTERIOR EXHAUST VENT NOW: Drifted snow blocking side-wall PVC furnace flues forces exhaust CO back into living spaces.'
    );
  }

  if (input.heatingSource === 'propane_kerosene_heater') {
    actions.push(
      'Never use unvented camp stoves, charcoal grills, or outdoor propane heaters indoors. Crack a window 1 inch if using indoor-rated catalytic heaters.'
    );
  }

  if (!input.batteryCoAlarmsTested) {
    actions.push(
      'Verify battery backup on UL-2034 Carbon Monoxide alarms on every sleeping level immediately.'
    );
  }

  if (actions.length > 0) {
    return {
      riskTier: 'Elevated Warning',
      estimatedCoPpmCategory: '35–150 PPM Accumulation Risk Without Ventilation / Flue Clearance',
      requiredActions: actions,
    };
  }

  return {
    riskTier: 'Safe',
    estimatedCoPpmCategory: '< 9 PPM Nominal Ambient Baseline',
    requiredActions: [
      'Generator setback (20+ ft), exterior furnace flue clearance, and battery CO alarms meet winter life-safety standards.',
    ],
  };
}

/**
 * Computes structural roof snow load in lbs/sq ft (psf) and compares against structural design limits.
 */
export function calculateRoofSnowLoad(input: RoofSnowLoadInput): RoofSnowLoadAssessment {
  // Density in psf per inch of depth
  const psfPerInchMap: Record<RoofSnowLoadInput['snowPackType'], number> = {
    fresh_powder: 0.65,
    settled_pack: 1.45,
    wet_rain_on_snow: 2.35,
    ice_crust_layered: 3.1,
  };

  const limitMap: Record<RoofSnowLoadInput['roofStructure'], number> = {
    pitched_residential: 40,
    flat_commercial_span: 30,
    aging_manufactured: 20,
  };

  const estimatedLoadPsf =
    Math.round(Math.max(0, input.snowDepthInches) * psfPerInchMap[input.snowPackType] * 10) / 10;
  const designLimitPsf = limitMap[input.roofStructure];
  const utilizationPct = Math.round((estimatedLoadPsf / designLimitPsf) * 100);

  if (utilizationPct >= 90) {
    return {
      estimatedLoadPsf,
      designLimitPsf,
      utilizationPct,
      riskTier: 'Critical Structural Overload',
      advisory:
        'Roof snow load is at or above 90% of structural design threshold. Evacuate wide-span rooms if creaking/door-binding occurs and deploy long-reach ground roof rakes.',
    };
  }

  if (utilizationPct >= 65) {
    return {
      estimatedLoadPsf,
      designLimitPsf,
      utilizationPct,
      riskTier: 'Caution — Rake Eaves',
      advisory:
        'Moderate-to-high roof load. Rake the lower 4 feet of eaves from ground level to prevent ice-dam backup and reduce asymmetric drift stress.',
    };
  }

  return {
    estimatedLoadPsf,
    designLimitPsf,
    utilizationPct,
    riskTier: 'Nominal',
    advisory:
      'Roof snow load is well within structural tolerance. Monitor if freezing rain falls on existing snowpack.',
  };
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
  estimatedSurvivalRuntimeHours: number;
  tailpipeCheckIntervalMinutes: number;
  advisory: string;
}

/**
 * Computes stranded winter motorist fuel runtime when cycling the engine heater intermittently.
 */
export function calculateStrandedVehicleFuelRuntime(
  input: StrandedVehicleInput
): StrandedVehicleAssessment {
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
  const estimatedSurvivalRuntimeHours =
    cycledBurnGalPerHr > 0 ? Math.round((availableGallons / cycledBurnGalPerHr) * 10) / 10 : 0;

  return {
    availableGallons,
    continuousIdleBurnGalPerHr,
    cycledBurnGalPerHr,
    estimatedSurvivalRuntimeHours,
    tailpipeCheckIntervalMinutes: 30,
    advisory:
      estimatedSurvivalRuntimeHours < 6
        ? 'Low fuel reserve: Run engine 10 minutes per hour only, huddle under wool blankets, and inspect exhaust tailpipe for snow blockage before every cycle.'
        : 'Sufficient fuel reserve for cycled cabin heating. Crack a downwind window 0.5 inch and clear snow from the tailpipe every 30 minutes.',
  };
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
}

/**
 * Recommends de-icing compound and computes exact poundage for sidewalks, steps, and driveways.
 */
export function calculateDeicerCoveragePlan(
  input: DeicerCoverageInput
): DeicerCoverageAssessment {
  const areaThousands = Math.max(0.1, input.surfaceAreaSqFt / 1000);

  if (input.petAndConcreteSafe) {
    const lbsPerK = input.pavementTempF < 15 ? 7.5 : 5.0;
    const totalPoundsRequired = Math.round(areaThousands * lbsPerK * 10) / 10;
    return {
      recommendedCompound: 'Magnesium Chloride Hexahydrate (Pet & Concrete Safe Pellets)',
      effectiveLimitTempF: -5,
      lbsPerThousandSqFt: lbsPerK,
      totalPoundsRequired,
      bags25LbCount: Math.max(1, Math.ceil(totalPoundsRequired / 25)),
      advisory:
        'Non-corrosive to cured concrete and gentle on pet paws down to -5°F. Pair with traction sand below -5°F.',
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
        'Pavement is warm enough (≥20°F) for standard rock salt. Apply evenly before snowfall compacts.',
    };
  }

  const lbsPerK = 3.5;
  const totalPoundsRequired = Math.round(areaThousands * lbsPerK * 10) / 10;
  return {
    recommendedCompound: 'Exothermic Calcium Chloride (CaCl₂) Flakes',
    effectiveLimitTempF: -25,
    lbsPerThousandSqFt: lbsPerK,
    totalPoundsRequired,
    bags25LbCount: Math.max(1, Math.ceil(totalPoundsRequired / 25)),
    advisory:
      'Rock salt fails below 20°F. Exothermic CaCl₂ releases heat on contact with moisture and melts ice down to -25°F.',
  };
}

export interface GeneratorWattageInput {
  runningWattsTotal: number;
  largestSurgeExtraWatts: number;
  generatorRatedRunningWatts: number;
  setbackDistanceFeet: number;
}

export interface GeneratorWattageAssessment {
  totalRunningWatts: number;
  peakStartingWattsRequired: number;
  recommendedGeneratorWatts: number;
  loadUtilizationPct: number;
  isOverloaded: boolean;
  isCoDistanceSafe: boolean;
  advisory: string;
}

/**
 * Evaluates portable generator electrical sizing and 20-foot carbon monoxide setback safety.
 */
export function calculateGeneratorWattagePlan(
  input: GeneratorWattageInput
): GeneratorWattageAssessment {
  const totalRunningWatts = Math.max(0, input.runningWattsTotal);
  const peakStartingWattsRequired = totalRunningWatts + Math.max(0, input.largestSurgeExtraWatts);
  const recommendedGeneratorWatts = Math.ceil((peakStartingWattsRequired * 1.15) / 100) * 100;
  const rated = Math.max(500, input.generatorRatedRunningWatts);
  const loadUtilizationPct = Math.round((totalRunningWatts / rated) * 100);
  const isOverloaded = totalRunningWatts > rated || peakStartingWattsRequired > rated * 1.25;
  const isCoDistanceSafe = input.setbackDistanceFeet >= 20;

  let advisory = 'Generator capacity and 20-foot outdoor setback meet winter safety requirements.';
  if (!isCoDistanceSafe) {
    advisory =
      'DANGER: Generator is closer than 20 feet to the structure. Relocate at least 20 feet outdoors with exhaust pointed away from windows and eaves.';
  } else if (isOverloaded) {
    advisory =
      'ELECTRICAL OVERLOAD: Stagger motor-driven appliances (furnace blower, refrigerator, sump pump) or upgrade generator capacity.';
  }

  return {
    totalRunningWatts,
    peakStartingWattsRequired,
    recommendedGeneratorWatts,
    loadUtilizationPct,
    isOverloaded,
    isCoDistanceSafe,
    advisory,
  };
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
}

/**
 * Computes required clothing thermal insulation (Clo value) and layering strategy using IREQ ergonomics.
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
    'Moisture-wicking merino wool or synthetic thermal base layer (never cotton)',
  ];
  if (requiredCloUnits >= 1.6) {
    layers.push('Insulating fleece or down mid-layer trapping dead-air pockets');
  }
  if (requiredCloUnits >= 2.2 || input.windSpeedMph >= 15) {
    layers.push('Windproof & waterproof breathable outer shell parka + insulated trousers');
  }
  if (windChillF <= 15) {
    layers.push('Insulated mittens (warmer than gloves), wool balaclava, and thermal boots');
  }

  return {
    windChillF,
    requiredCloUnits,
    recommendedLayers: layers,
    overexertionSweatWarning: input.activityLevel === 'heavy_shoveling',
  };
}

