import React, { useState } from 'react';
import { BatteryCharging, Truck } from 'lucide-react';
import {
  canPerformAction,
  evaluateSnowEmergencyParking,
  Ics213ResourceRequest,
  MedicalLifelineRecord,
  MunicipalInventorySnapshot,
  PlowCorridor,
  SnowEmergencyPhase,
  UserProfile,
  UserRole,
} from '../utils/frostguardLogic';
import {
  assessFrostbiteRisk,
  calculateRoofSnowLoad,
  calculateTriageScore,
  CarbonMonoxideInput,
  evaluateCarbonMonoxideRisk,
  evaluateMdssTreatment,
  InsulationGrade,
  PipeFreezeInput,
  predictPipeFreezeRisk,
  RoofSnowLoadInput,
  simulateIndoorHeatLoss,
} from '../utils/winterPhysics';
import { ThreePlowSimulationPanel } from './ThreePlowSimulationPanel';

interface PlowAndGridOperationsViewProps {
  subPage: 'plowgrid' | 'lifelines';
  onSwitchSubPage: (page: 'plowgrid' | 'lifelines') => void;
  currentUser: UserProfile;
  plowCorridors: PlowCorridor[];
  medicalLifelines: MedicalLifelineRecord[];
  ics213Requests?: Ics213ResourceRequest[];
  municipalInventory?: MunicipalInventorySnapshot;
  onDispatchPlowSweep: (corridorId: string) => Promise<void>;
  onRegisterMedicalLifeline: (payload: {
    approximateBlock: string;
    substationFeeder: string;
    medicalDevice: MedicalLifelineRecord['medicalDevice'];
    batteryHoursRemaining: number;
    substationEtrHours: number;
    indoorTempF: number;
  }) => Promise<void>;
  onInterveneMedicalLifeline: (
    lifelineId: string,
    interventionStatus: 'Mobile Battery Unit Dispatched' | 'Transferred to Microgrid Hub'
  ) => Promise<void>;
  onCreateIcs213Request?: (payload: {
    resourceType: Ics213ResourceRequest['resourceType'];
    quantityRequested: number;
    requestingSector: string;
    destinationFacility: string;
    priority: Ics213ResourceRequest['priority'];
  }) => Promise<void>;
  onAdvanceIcs213Request?: (requestId: string) => Promise<void>;
  onSwitchRole: (role: UserRole) => void;
}

const SNOW_PHASES: SnowEmergencyPhase[] = [
  'Day 1 - Night Plow Routes',
  'Day 2 - Even Addresses',
  'Day 3 - Odd Addresses',
];

export const PlowAndGridOperationsView: React.FC<PlowAndGridOperationsViewProps> = ({
  subPage,
  onSwitchSubPage,
  currentUser,
  plowCorridors,
  medicalLifelines,
  ics213Requests = [],
  municipalInventory,
  onDispatchPlowSweep,
  onRegisterMedicalLifeline,
  onInterveneMedicalLifeline,
  onCreateIcs213Request,
  onAdvanceIcs213Request,
  onSwitchRole,
}) => {
  // 1. Snow Emergency Street Parking Lookup State
  const [activePhase, setActivePhase] = useState<SnowEmergencyPhase>('Day 1 - Night Plow Routes');
  const [lookupAddress, setLookupAddress] = useState<string>('2600 Lyndale Ave N');
  const [sweepingCorridorId, setSweepingCorridorId] = useState<string | null>(null);

  // 1b. Frostline De-Icing Model Pavement Freeze & Chemical Dilution Simulator State
  const [mdssPavementTempF, setMdssPavementTempF] = useState<number>(11);
  const [mdssSnowRateInHr, setMdssSnowRateInHr] = useState<number>(1.2);
  const [mdssWindMph, setMdssWindMph] = useState<number>(22);
  const [mdssLeadHours, setMdssLeadHours] = useState<number>(1.5);

  // 1c. Frostline Depot Resource Request Resource Request Form State
  const [icsType, setIcsType] =
    useState<Ics213ResourceRequest['resourceType']>('Road Salt Bulk (Tons)');
  const [icsQty, setIcsQty] = useState<number>(50);
  const [icsSector, setIcsSector] = useState<string>('North Sector (Feeder 7B)');
  const [icsDest, setIcsDest] = useState<string>('26th St N Staging Yard');
  const [icsPriority, setIcsPriority] =
    useState<Ics213ResourceRequest['priority']>('Urgent Operational');

  // 2. Medical Lifeline Registration Form State
  const [approxBlock, setApproxBlock] = useState('');
  const [feederName, setFeederName] = useState('Feeder 7B — North Lyndale (OUTAGE ACTIVE)');
  const [deviceType, setDeviceType] =
    useState<MedicalLifelineRecord['medicalDevice']>('Oxygen Concentrator');
  const [batteryHours, setBatteryHours] = useState<number>(2.0);
  const [etrHours, setEtrHours] = useState<number>(4.5);
  const [indoorTempF, setIndoorTempF] = useState<number>(49);
  const [lifelineFormError, setLifelineFormError] = useState<string | null>(null);
  const [submittingLifeline, setSubmittingLifeline] = useState(false);

  // 3. Interactive Winter Thermodynamics & Indoor Heat-Loss Decay Simulator State
  const [simInitialIndoorF, setSimInitialIndoorF] = useState<number>(68);
  const [simOutdoorTempF, setSimOutdoorTempF] = useState<number>(-8);
  const [simWindMph, setSimWindMph] = useState<number>(28);
  const [simInsulation] = useState<InsulationGrade>('standard');
  const [simSingleRoom, setSimSingleRoom] = useState<boolean>(true);
  const [simWindowBlankets, setSimWindowBlankets] = useState<boolean>(true);

  // 4. Pipe-Freeze, Carbon Monoxide & Roof Snow-Load Engineering Lab State
  const [pipeLocation, setPipeLocation] =
    useState<PipeFreezeInput['pipeLocation']>('exterior_uninsulated');
  const [faucetDripActive, setFaucetDripActive] = useState<boolean>(false);
  const [cabinetDoorsOpen, setCabinetDoorsOpen] = useState<boolean>(true);

  const [coHeatingSource, setCoHeatingSource] =
    useState<CarbonMonoxideInput['heatingSource']>('portable_generator');
  const [generatorSetbackFeet, setGeneratorSetbackFeet] = useState<number>(22);
  const [exteriorFlueCleared, setExteriorFlueCleared] = useState<boolean>(true);
  const [coAlarmsTested, setCoAlarmsTested] = useState<boolean>(true);

  const [roofSnowDepthIn, setRoofSnowDepthIn] = useState<number>(14);
  const [roofSnowPackType, setRoofSnowPackType] =
    useState<RoofSnowLoadInput['snowPackType']>('settled_pack');
  const [roofStructure, setRoofStructure] =
    useState<RoofSnowLoadInput['roofStructure']>('pitched_residential');

  const isResponderAuthorized = canPerformAction(currentUser.role, 'assign_responder_team');
  const parkingResult = evaluateSnowEmergencyParking(lookupAddress, activePhase);

  const mdssPrescription = evaluateMdssTreatment({
    pavementTempF: mdssPavementTempF,
    snowfallRateInPerHr: mdssSnowRateInHr,
    windSpeedMph: mdssWindMph,
    preWetLeadTimeHours: mdssLeadHours,
  });

  const frostbiteAssessment = assessFrostbiteRisk(simOutdoorTempF, simWindMph);
  const heatLossSim = simulateIndoorHeatLoss({
    initialIndoorTempF: simInitialIndoorF,
    outdoorTempF: simOutdoorTempF,
    windSpeedMph: simWindMph,
    insulation: simInsulation,
    singleRoomSealed: simSingleRoom,
    windowBlanketsApplied: simWindowBlankets,
    occupantCount: 3,
  });
  const triageCalc = calculateTriageScore({
    category: 'grid_outage_hypothermia',
    currentTempF: heatLossSim.tempAt12HoursF,
    hasMedicalDeviceDependency: true,
    hasVulnerableOccupants: true,
    snowDepthInches: 11,
    roadCleared: false,
  });

  const pipePrediction = predictPipeFreezeRisk({
    indoorTempF: heatLossSim.tempAt12HoursF,
    outdoorTempF: simOutdoorTempF,
    pipeLocation,
    faucetDripActive,
    cabinetDoorsOpen,
  });

  const coAssessment = evaluateCarbonMonoxideRisk({
    heatingSource: coHeatingSource,
    generatorSetbackFeet,
    exteriorFlueClearedOfSnow: exteriorFlueCleared,
    batteryCoAlarmsTested: coAlarmsTested,
  });

  const roofAssessment = calculateRoofSnowLoad({
    snowDepthInches: roofSnowDepthIn,
    snowPackType: roofSnowPackType,
    roofStructure,
  });

  const handleTriggerSweep = async (corridorId: string) => {
    setSweepingCorridorId(corridorId);
    try {
      await onDispatchPlowSweep(corridorId);
    } finally {
      setSweepingCorridorId(null);
    }
  };

  const handleLifelineSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (approxBlock.trim().length < 4) {
      setLifelineFormError(
        'Enter an approximate street block (exact house numbers will be privacy-masked).'
      );
      return;
    }
    setLifelineFormError(null);
    setSubmittingLifeline(true);
    try {
      await onRegisterMedicalLifeline({
        approximateBlock: approxBlock,
        substationFeeder: feederName,
        medicalDevice: deviceType,
        batteryHoursRemaining: batteryHours,
        substationEtrHours: etrHours,
        indoorTempF,
      });
      setApproxBlock('');
    } finally {
      setSubmittingLifeline(false);
    }
  };

  const handleIcs213Submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onCreateIcs213Request || icsDest.trim().length < 3) return;
    await onCreateIcs213Request({
      resourceType: icsType,
      quantityRequested: icsQty,
      requestingSector: icsSector,
      destinationFacility: icsDest,
      priority: icsPriority,
    });
  };

  const avgPassability = Math.round(
    plowCorridors.reduce((acc, c) => acc + c.passabilityIndex, 0) /
      Math.max(1, plowCorridors.length)
  );
  const criticalLifelinesCount = medicalLifelines.filter(
    (m) => m.urgencyTier === 'Critical Deficit'
  ).length;

  return (
    <div className="space-y-6">
      {/* Page Header & Dedicated Page Switcher */}
      <div className="p-5 bg-white border border-[#d6d7d9] rounded-md flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[#3d4551]">
            <span>
              {subPage === 'plowgrid'
                ? '03. Municipal 511 Plow Fleet, Frostline De-Icing Model & ICS-213 Logistics'
                : '04. Utility Grid Lifelines & Winter Thermodynamics Suite'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-[#1b1b1b]">Active Phase: {activePhase}</span>
          </div>
          <h1 className="text-2xl font-semibold text-[#1b1b1b] mt-1">
            {subPage === 'plowgrid'
              ? '511 Snowplow Corridors, Frostline De-Icing Model Prescriptions & EOC Logistics'
              : 'Confidential Medical Power Lifelines & 36-Hour Outage Physics Lab'}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center gap-1 p-1 bg-[#f9f9f7] border border-[#d6d7d9] rounded-md">
            <button
              type="button"
              onClick={() => onSwitchSubPage('plowgrid')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                subPage === 'plowgrid'
                  ? 'bg-[#3d6317] text-white'
                  : 'text-[#3d4551] hover:text-[#1b1b1b]'
              }`}
            >
              511 Plow & MDSS ({avgPassability}/100)
            </button>
            <button
              type="button"
              onClick={() => onSwitchSubPage('lifelines')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                subPage === 'lifelines'
                  ? 'bg-[#3d6317] text-white'
                  : 'text-[#3d4551] hover:text-[#1b1b1b]'
              }`}
            >
              Medical Lifelines & Thermal Lab ({criticalLifelinesCount} Critical)
            </button>
          </div>
        </div>
      </div>

      {subPage === 'plowgrid' ? (
        /* PAGE 03: 3D Tactical 511 Snowplow Simulation + 511 Corridors + Snow Emergency Parking + Frostline De-Icing Model + ICS-213 Logistics */
        <div className="space-y-6">
          <ThreePlowSimulationPanel
            corridors={plowCorridors}
            onTriggerRealSweep={(corridorId) => {
              if (isResponderAuthorized) {
                handleTriggerSweep(corridorId);
              }
            }}
          />

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* Left 7 Cols: 511 Snowplow & Pre-Wet Brine Fleet Telemetry Table */}
            <div className="lg:col-span-7 bg-white border border-[#d6d7d9] rounded-md overflow-hidden flex flex-col">
              <div className="p-4 border-b border-[#d6d7d9] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-[#1b1b1b] flex items-center gap-2">
                    <Truck className="w-4 h-4 text-[#1b1b1b]" />
                    <span>511 Snowplow & Pre-Wet Brine Arterial Corridors</span>
                  </h2>
                  <p className="text-xs text-[#3d4551] mt-0.5">
                    Rock salt loses de-icing efficiency below 15°F pavement temperature; pre-wet
                    MgCl2 brine required
                  </p>
                </div>
                {!isResponderAuthorized && (
                  <button
                    type="button"
                    onClick={() => onSwitchRole('Responder')}
                    className="px-3 py-1.5 text-xs font-medium bg-[#3d6317] hover:bg-[#2d4a10] text-white rounded transition-colors whitespace-nowrap shrink-0"
                  >
                    Switch to Responder to Dispatch Plows
                  </button>
                )}
              </div>

              <div className="overflow-x-auto flex-1">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#d6d7d9] text-xs font-medium text-[#3d4551] bg-[#f9f9f7]">
                      <th className="py-2.5 px-4">Corridor & Priority Tier</th>
                      <th className="py-2.5 px-4">Snow / Pavement</th>
                      <th className="py-2.5 px-4">Passability Index</th>
                      <th className="py-2.5 px-4 text-right">511 Fleet Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#232630] text-xs">
                    {plowCorridors.map((cor) => (
                      <tr key={cor.id} className="hover:bg-white transition-colors">
                        <td className="py-3.5 px-4">
                          <div className="font-medium text-[#1b1b1b]">{cor.routeName}</div>
                          <div className="text-[#3d4551] font-mono text-[11px] mt-0.5">
                            {cor.id} · {cor.assignedTruckCallsign} · {cor.operatorStatus}
                          </div>
                          <div className="text-[11px] text-[#5b616b] mt-0.5">{cor.priorityTier}</div>
                        </td>
                        <td className="py-3.5 px-4 font-mono tabular-nums whitespace-nowrap">
                          <div className="text-[#1b1b1b]">
                            Snow: <strong>{cor.snowDepthInches}&Prime;</strong>
                          </div>
                          <div
                            className={cor.pavementTempF < 15 ? 'text-[#946300]' : 'text-[#3d4551]'}
                          >
                            Pavement: {cor.pavementTempF}°F ·{' '}
                            {cor.treatedWithBrine ? 'Brined' : 'Untreated'}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 font-mono tabular-nums">
                          <div className="flex items-center justify-between mb-1">
                            <span
                              className={
                                cor.passabilityIndex >= 75
                                  ? 'text-[#3d6317] font-semibold'
                                  : cor.passabilityIndex >= 45
                                  ? 'text-[#946300] font-semibold'
                                  : 'text-[#c31c2e] font-semibold'
                              }
                            >
                              {cor.passabilityIndex} / 100
                            </span>
                            <span className="text-[11px] text-[#5b616b]">
                              {cor.lastPlowedHoursAgo}h ago
                            </span>
                          </div>
                          <div className="w-28 h-1.5 bg-[#f9f9f7] rounded overflow-hidden">
                            <div
                              className={`h-full ${
                                cor.passabilityIndex >= 75
                                  ? 'bg-[#65a386]'
                                  : cor.passabilityIndex >= 45
                                  ? 'bg-[#c8934b]'
                                  : 'bg-[#c95b5b]'
                              }`}
                              style={{ width: `${cor.passabilityIndex}%` }}
                            />
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          {isResponderAuthorized ? (
                            <button
                              type="button"
                              disabled={
                                sweepingCorridorId === cor.id ||
                                cor.operatorStatus === 'Cleared & Salted'
                              }
                              onClick={() => handleTriggerSweep(cor.id)}
                              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${
                                cor.operatorStatus === 'Cleared & Salted'
                                  ? 'bg-white text-[#3d6317] border border-[#d6d7d9] cursor-default'
                                  : 'bg-[#3d6317] hover:bg-[#2d4a10] text-white'
                              }`}
                            >
                              {sweepingCorridorId === cor.id
                                ? 'Dispatching...'
                                : cor.operatorStatus === 'Cleared & Salted'
                                ? 'Cleared & Salted'
                                : 'Deploy Plow + Brine'}
                            </button>
                          ) : (
                            <span className="font-mono text-[11px] text-[#5b616b]">
                              {cor.dataOrigin}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Right 5 Cols: Interactive Snow Emergency Street Parking & Tow-Prevention Lookup */}
            <div className="lg:col-span-5 bg-white border border-[#d6d7d9] rounded-md p-5 flex flex-col justify-between space-y-4">
              <div className="space-y-4">
                <div className="border-b border-[#d6d7d9] pb-3">
                  <div className="text-xs font-mono text-[#3d4551]">
                    03B. Municipal Snow Emergency Curb Compliance
                  </div>
                  <h2 className="text-base font-semibold text-[#1b1b1b] mt-0.5">
                    Snow Emergency Street Parking & Tow-Prevention Checker
                  </h2>
                  <p className="text-xs text-[#3d4551] mt-0.5">
                    Parked cars blocking snowplows delay ambulance ingress. Verify whether your curb
                    side is restricted during the active municipal plow phase.
                  </p>
                </div>

                {/* Active Phase Selector */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#1b1b1b]">
                    1. Active Municipal Snow Emergency Plow Phase
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                    {SNOW_PHASES.map((phase) => (
                      <button
                        key={phase}
                        type="button"
                        onClick={() => setActivePhase(phase)}
                        className={`px-2.5 py-2 text-xs font-medium rounded border text-left transition-colors ${
                          activePhase === phase
                            ? 'bg-[#3d6317] text-white border-[#3d6317]'
                            : 'bg-[#f9f9f7] text-[#1b1b1b] border-[#d6d7d9] hover:border-[#c6c8cb]'
                        }`}
                      >
                        {phase}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Address Input + Quick Presets */}
                <div className="space-y-2">
                  <label
                    htmlFor="snowParkingAddressInput"
                    className="block text-xs font-medium text-[#1b1b1b]"
                  >
                    2. Enter Street Address to Check Curb-to-Curb Plow Rules
                  </label>
                  <input
                    id="snowParkingAddressInput"
                    type="text"
                    value={lookupAddress}
                    onChange={(e) => setLookupAddress(e.target.value)}
                    placeholder="e.g. 2418 Aldrich Ave N or 2600 Lyndale Ave N"
                    className="w-full px-3 py-2 text-xs bg-[#f9f9f7] border border-[#d6d7d9] rounded text-[#1b1b1b] focus:outline-none focus:border-zinc-500"
                  />
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="text-[#3d4551]">Test sample addresses:</span>
                    {['2600 Lyndale Ave N', '2418 Aldrich Ave N', '1911 3rd Ave S'].map(
                      (sample) => (
                        <button
                          key={sample}
                          type="button"
                          onClick={() => setLookupAddress(sample)}
                          className="px-2 py-0.5 bg-[#f9f9f7] hover:bg-[#f2f5ee] border border-[#d6d7d9] rounded text-[#1b1b1b] font-mono"
                        >
                          {sample}
                        </button>
                      )
                    )}
                  </div>
                </div>

                {/* Real-Time Rule Evaluation Result Card */}
                <div
                  data-testid="snow-parking-result-card"
                  className="p-4 rounded-md border border-[#d6d7d9] bg-[#f9f9f7] space-y-2"
                >
                  <div className="flex items-center justify-between text-xs font-mono">
                    <span
                      className={
                        parkingResult.parkingAllowed
                          ? 'text-[#3d6317] font-semibold'
                          : 'text-[#c31c2e] font-semibold'
                      }
                    >
                      {parkingResult.ruleHeadline}
                    </span>
                    <span className="text-[#3d4551]">{parkingResult.detectedSide}</span>
                  </div>
                  <p className="text-xs text-[#1b1b1b] leading-relaxed">
                    {parkingResult.instruction}
                  </p>
                </div>
              </div>

              <div className="pt-3 border-t border-[#d6d7d9] text-[11px] text-[#5b616b] font-mono flex items-center justify-between">
                <span>Rule Engine: Municipal 3-Day Curb-to-Curb Protocol</span>
                <span>Zero-Tow Ambulance Access</span>
              </div>
            </div>
          </div>

          {/* Row 2 on Page 03: Frostline De-Icing Model Pavement Freeze & Chemical Dilution Simulator (6 Cols) + Frostline Depot Resource Request & Depot Inventory (6 Cols) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* Left 6 Cols: Frostline De-Icing Model Chemical & Pavement Freeze Simulator */}
            <div className="lg:col-span-6 bg-white border border-[#d6d7d9] rounded-md p-5 space-y-4">
              <div className="border-b border-[#d6d7d9] pb-3">
                <div className="text-xs font-mono text-[#3d4551]">
                  03C. Frostline De-Icing Model Maintenance Decision Support
                </div>
                <h2 className="text-base font-semibold text-[#1b1b1b] mt-0.5">
                  Pavement Subsurface Freeze &amp; Chemical Dilution Prescriber
                </h2>
                <p className="text-xs text-[#3d4551] mt-0.5">
                  Models eutectic freezing limits for NaCl (15°F), MgCl₂ (-5°F), and CaCl₂ (-20°F)
                  to prevent over-salting and chemical refreeze glaze.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 bg-[#f9f9f7] border border-[#d6d7d9] rounded space-y-1">
                  <label className="block text-[#3d4551]">
                    Pavement Temp:{' '}
                    <strong className="text-[#1b1b1b] font-mono">{mdssPavementTempF}°F</strong>
                  </label>
                  <input
                    type="range"
                    min="-25"
                    max="32"
                    value={mdssPavementTempF}
                    onChange={(e) => setMdssPavementTempF(Number(e.target.value))}
                    className="w-full accent-zinc-200"
                  />
                </div>

                <div className="p-3 bg-[#f9f9f7] border border-[#d6d7d9] rounded space-y-1">
                  <label className="block text-[#3d4551]">
                    Snowfall Rate:{' '}
                    <strong className="text-[#1b1b1b] font-mono">{mdssSnowRateInHr}&Prime;/hr</strong>
                  </label>
                  <input
                    type="range"
                    min="0.2"
                    max="3.5"
                    step="0.2"
                    value={mdssSnowRateInHr}
                    onChange={(e) => setMdssSnowRateInHr(Number(e.target.value))}
                    className="w-full accent-zinc-200"
                  />
                </div>

                <div className="p-3 bg-[#f9f9f7] border border-[#d6d7d9] rounded space-y-1">
                  <label className="block text-[#3d4551]">
                    Crosswind:{' '}
                    <strong className="text-[#1b1b1b] font-mono">{mdssWindMph} mph</strong>
                  </label>
                  <input
                    type="range"
                    min="0"
                    max="50"
                    value={mdssWindMph}
                    onChange={(e) => setMdssWindMph(Number(e.target.value))}
                    className="w-full accent-zinc-200"
                  />
                </div>

                <div className="p-3 bg-[#f9f9f7] border border-[#d6d7d9] rounded space-y-1">
                  <label className="block text-[#3d4551]">
                    Pre-Wet Lead Time:{' '}
                    <strong className="text-[#1b1b1b] font-mono">{mdssLeadHours}h</strong>
                  </label>
                  <input
                    type="range"
                    min="0"
                    max="3"
                    step="0.5"
                    value={mdssLeadHours}
                    onChange={(e) => setMdssLeadHours(Number(e.target.value))}
                    className="w-full accent-zinc-200"
                  />
                </div>
              </div>

              <div className="p-4 bg-[#f9f9f7] border border-[#d6d7d9] rounded space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 font-mono">
                  <span className="text-[#3d4551]">Prescribed Treatment Agent</span>
                  <span className="text-[#3d6317] font-semibold">
                    +{mdssPrescription.projectedPassabilityGain} Passability Gain
                  </span>
                </div>
                <div className="text-sm font-semibold text-[#1b1b1b]">
                  {mdssPrescription.recommendedAgent}
                </div>
                <div className="grid grid-cols-3 divide-x divide-[#232630] border-t border-b border-[#d6d7d9] py-2 font-mono text-[11px]">
                  <div className="pr-2">
                    <div className="text-[#5b616b]">Application Rate</div>
                    <div className="text-[#1b1b1b] mt-0.5">
                      {mdssPrescription.applicationRateLabel}
                    </div>
                  </div>
                  <div className="px-2">
                    <div className="text-[#5b616b]">Dilution Window</div>
                    <div className="text-[#1b1b1b] mt-0.5">
                      {mdssPrescription.effectiveDilutionWindowHours} hrs before re-treat
                    </div>
                  </div>
                  <div className="pl-2">
                    <div className="text-[#5b616b]">Eutectic Limit</div>
                    <div className="text-[#1b1b1b] mt-0.5">
                      {mdssPrescription.eutecticThresholdF}°F (Margin{' '}
                      {mdssPrescription.freezePointMarginF > 0 ? '+' : ''}
                      {mdssPrescription.freezePointMarginF}°F)
                    </div>
                  </div>
                </div>
                <p className="text-[#3d4551] leading-relaxed">{mdssPrescription.rationale}</p>
              </div>
            </div>

            {/* Right 6 Cols: Frostline Depot Resource Request Resource Requests & Municipal Salt/Brine Depot Inventory */}
            <div className="lg:col-span-6 bg-white border border-[#d6d7d9] rounded-md p-5 space-y-4">
              <div className="border-b border-[#d6d7d9] pb-3 flex items-center justify-between">
                <div>
                  <div className="text-xs font-mono text-[#3d4551]">
                    03D. Frostline Depot Resource Request · EOC Mutual Aid &amp; Depot Logistics
                  </div>
                  <h2 className="text-base font-semibold text-[#1b1b1b] mt-0.5">
                    Municipal Salt/Brine Reserves &amp; Inter-Agency Resource Requests
                  </h2>
                </div>
                <span className="text-xs font-mono text-[#5b616b]">
                  {ics213Requests.length} Active Requests
                </span>
              </div>

              {municipalInventory && (
                <div className="grid grid-cols-2 sm:grid-cols-4 border border-[#d6d7d9] rounded bg-[#f9f9f7] divide-y sm:divide-y-0 sm:divide-x divide-[#232630] font-mono text-xs tabular-nums">
                  <div className="p-2.5">
                    <div className="text-[11px] text-[#3d4551] font-sans">Road Salt Stock</div>
                    <div className="text-sm font-semibold text-[#1b1b1b] mt-0.5">
                      {municipalInventory.roadSaltTonsAvailable} /{' '}
                      {municipalInventory.roadSaltTonsCapacity}t
                    </div>
                  </div>
                  <div className="p-2.5">
                    <div className="text-[11px] text-[#3d4551] font-sans">MgCl₂ Brine</div>
                    <div className="text-sm font-semibold text-[#1b1b1b] mt-0.5">
                      {(municipalInventory.mgcl2BrineGallonsAvailable / 1000).toFixed(1)}k gal
                    </div>
                  </div>
                  <div className="p-2.5">
                    <div className="text-[11px] text-[#3d4551] font-sans">50kW Generators</div>
                    <div className="text-sm font-semibold text-[#3d6317] mt-0.5">
                      {municipalInventory.mobileGeneratorsAvailable} /{' '}
                      {municipalInventory.mobileGeneratorsTotal} staged
                    </div>
                  </div>
                  <div className="p-2.5">
                    <div className="text-[11px] text-[#3d4551] font-sans">Rotary Blowers</div>
                    <div className="text-sm font-semibold text-[#1b1b1b] mt-0.5">
                      {municipalInventory.rotaryPlowsActive} /{' '}
                      {municipalInventory.rotaryPlowsTotal} active
                    </div>
                  </div>
                </div>
              )}

              {/* Active Depot Resource Request Ledger */}
              <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                {ics213Requests.map((req) => (
                  <div
                    key={req.id}
                    className="p-3 bg-[#f9f9f7] border border-[#d6d7d9] rounded text-xs flex items-center justify-between gap-3"
                  >
                    <div className="space-y-0.5">
                      <div className="font-mono text-[11px] text-[#3d4551]">
                        {req.id} · {req.priority} · {req.timestamp}
                      </div>
                      <div className="font-medium text-[#1b1b1b]">
                        {req.quantityRequested}x {req.resourceType} → {req.destinationFacility}
                      </div>
                      <div className="text-[11px] text-[#5b616b]">
                        Sector: {req.requestingSector} · Requested by {req.requestedBy}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`font-mono text-[11px] ${
                          req.status === 'Delivered'
                            ? 'text-[#3d6317]'
                            : req.status === 'En Route'
                            ? 'text-[#946300]'
                            : 'text-[#1b1b1b]'
                        }`}
                      >
                        {req.status}
                      </span>
                      {isResponderAuthorized &&
                        onAdvanceIcs213Request &&
                        req.status !== 'Delivered' && (
                          <button
                            type="button"
                            onClick={() => onAdvanceIcs213Request(req.id)}
                            className="px-2 py-1 text-[11px] font-medium bg-[#f2f5ee] hover:bg-[#e8ede0] text-[#1b1b1b] border border-[#c6c8cb] rounded"
                          >
                            Advance →
                          </button>
                        )}
                    </div>
                  </div>
                ))}
              </div>

              {/* File New Depot Resource Request Form */}
              {isResponderAuthorized && onCreateIcs213Request ? (
                <form
                  onSubmit={handleIcs213Submit}
                  className="pt-3 border-t border-[#d6d7d9] grid grid-cols-1 sm:grid-cols-12 gap-2 text-xs"
                >
                  <select
                    aria-label="ICS-213 Resource Type"
                    value={icsType}
                    onChange={(e) =>
                      setIcsType(e.target.value as Ics213ResourceRequest['resourceType'])
                    }
                    className="sm:col-span-5 px-2.5 py-1.5 bg-[#f9f9f7] border border-[#d6d7d9] rounded text-[#1b1b1b]"
                  >
                    <option value="Road Salt Bulk (Tons)">Road Salt Bulk (Tons)</option>
                    <option value="Liquid MgCl2 Pre-Wet Brine (Gallons)">
                      Liquid MgCl2 Pre-Wet Brine (Gallons)
                    </option>
                    <option value="Mobile 50kW Diesel Generator Trailer">
                      Mobile 50kW Diesel Generator Trailer
                    </option>
                    <option value="Heavy Rotary Snowblower Wing">
                      Heavy Rotary Snowblower Wing
                    </option>
                    <option value="Accessible Para-Transit Warming Van">
                      Accessible Para-Transit Warming Van
                    </option>
                  </select>
                  <input
                    type="number"
                    min="1"
                    max="5000"
                    aria-label="Quantity Requested"
                    value={icsQty}
                    onChange={(e) => setIcsQty(Number(e.target.value))}
                    className="sm:col-span-2 px-2.5 py-1.5 bg-[#f9f9f7] border border-[#d6d7d9] rounded text-[#1b1b1b] font-mono"
                  />
                  <input
                    type="text"
                    aria-label="Destination Staging Facility"
                    value={icsDest}
                    onChange={(e) => setIcsDest(e.target.value)}
                    placeholder="Staging destination..."
                    className="sm:col-span-3 px-2.5 py-1.5 bg-[#f9f9f7] border border-[#d6d7d9] rounded text-[#1b1b1b]"
                  />
                  <button
                    type="submit"
                    className="sm:col-span-2 px-3 py-1.5 font-medium bg-[#3d6317] hover:bg-[#2d4a10] text-white rounded"
                  >
                    Submit Resource Request
                  </button>
                </form>
              ) : null}
            </div>
          </div>
        </div>
      ) : (
        /* PAGE 04: Confidential Medical Power Lifeline Matrix + 36-Hour Heat-Loss Lab + Pipe-Freeze, CO & Roof Snow-Load Suite */
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* Left 8 Cols: Medical Lifeline Battery-vs-Outage ETR Matrix */}
            <div className="lg:col-span-8 bg-white border border-[#d6d7d9] rounded-md overflow-hidden flex flex-col">
              <div className="p-4 border-b border-[#d6d7d9] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-[#1b1b1b] flex items-center gap-2">
                    <BatteryCharging className="w-4 h-4 text-[#1b1b1b]" />
                    <span>
                      Confidential Medical Power Lifeline vs. Substation Outage ETR Triage Matrix
                    </span>
                  </h2>
                  <p className="text-xs text-[#3d4551] mt-0.5">
                    Compares life-sustaining medical device backup battery reserves against utility
                    substation Estimated Time of Restoration (ETR). Exact house numbers are masked.
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto flex-1">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#d6d7d9] text-xs font-medium text-[#3d4551] bg-[#f9f9f7]">
                      <th className="py-2.5 px-4">Household & Masked Zone</th>
                      <th className="py-2.5 px-4">Medical Equipment & Feeder</th>
                      <th className="py-2.5 px-4">Battery vs. ETR Margin</th>
                      <th className="py-2.5 px-4 text-right">Responder Intervention</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#232630] text-xs">
                    {medicalLifelines.map((item) => (
                      <tr key={item.id} className="hover:bg-white transition-colors">
                        <td className="py-3.5 px-4">
                          <div className="font-mono font-semibold text-[#1b1b1b]">
                            {item.id} · {item.householdCode}
                          </div>
                          <div className="text-[#3d4551] mt-0.5">{item.approximateBlock}</div>
                          <div className="text-[11px] font-mono text-[#5b616b] mt-0.5">
                            Indoor Temp: {item.indoorTempF}°F · {item.dataOrigin}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-medium text-[#1b1b1b]">{item.medicalDevice}</div>
                          <div className="text-[#3d4551] text-[11px] mt-0.5">
                            {item.substationFeeder}
                          </div>
                          <div className="text-[11px] text-[#3d4551] mt-1">
                            {item.recommendedAction}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 font-mono tabular-nums whitespace-nowrap">
                          <div
                            className={
                              item.urgencyTier === 'Critical Deficit'
                                ? 'text-[#c31c2e] font-semibold'
                                : item.urgencyTier === 'Tight Margin'
                                ? 'text-[#946300] font-semibold'
                                : 'text-[#3d6317] font-semibold'
                            }
                          >
                            {item.urgencyTier} ({item.batteryMarginHours > 0 ? '+' : ''}
                            {item.batteryMarginHours}h)
                          </div>
                          <div className="text-[#1b1b1b] mt-0.5">
                            Battery: {item.batteryHoursRemaining}h · ETR: {item.substationEtrHours}h
                          </div>
                          <div className="text-[11px] text-[#5b616b] mt-0.5">
                            Status: {item.interventionStatus}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          {isResponderAuthorized ? (
                            <div className="flex flex-col items-end gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  onInterveneMedicalLifeline(
                                    item.id,
                                    'Mobile Battery Unit Dispatched'
                                  )
                                }
                                className="px-2.5 py-1 text-xs font-medium bg-[#3d6317] hover:bg-[#2d4a10] text-white rounded transition-colors"
                              >
                                Dispatch Mobile Battery (+12h)
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onInterveneMedicalLifeline(
                                    item.id,
                                    'Transferred to Microgrid Hub'
                                  )
                                }
                                className="px-2.5 py-1 text-[11px] font-medium bg-white hover:bg-[#e8ede0] text-[#1b1b1b] border border-[#d6d7d9] rounded transition-colors"
                              >
                                Transfer to Microgrid Shelter
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onSwitchRole('Responder')}
                              className="text-[11px] font-mono text-[#3d4551] hover:text-[#1b1b1b] underline"
                            >
                              Switch to Responder →
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Right 4 Cols: Register Medical Power Lifeline Household Form */}
            <div className="lg:col-span-4 bg-white border border-[#d6d7d9] rounded-md p-5 flex flex-col justify-between space-y-4">
              <form onSubmit={handleLifelineSubmit} className="space-y-3.5">
                <div className="border-b border-[#d6d7d9] pb-3">
                  <div className="text-xs font-mono text-[#3d4551]">
                    04B. Privacy-Masked Lifeline Intake
                  </div>
                  <h3 className="text-base font-semibold text-[#1b1b1b] mt-0.5">
                    Register Power-Dependent Medical Equipment
                  </h3>
                  <p className="text-xs text-[#3d4551] mt-0.5">
                    Log backup battery runtime during grid outages so responders can prioritize
                    mobile power stations before depletion.
                  </p>
                </div>

                {lifelineFormError && (
                  <div className="p-2.5 bg-[#fbf3f4] border border-[#c31c2e] rounded text-xs text-[#c31c2e]">
                    {lifelineFormError}
                  </div>
                )}

                <div>
                  <label
                    htmlFor="lifelineBlockInput"
                    className="block text-xs font-medium text-[#1b1b1b] mb-1"
                  >
                    Street Address or Block (Auto-Masked for Privacy)
                  </label>
                  <input
                    id="lifelineBlockInput"
                    type="text"
                    value={approxBlock}
                    onChange={(e) => setApproxBlock(e.target.value)}
                    placeholder="e.g. 2514 Emerson Ave N"
                    className="w-full px-3 py-1.5 text-xs bg-[#f9f9f7] border border-[#d6d7d9] rounded text-[#1b1b1b]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="lifelineDeviceSelect"
                    className="block text-xs font-medium text-[#1b1b1b] mb-1"
                  >
                    Life-Sustaining Medical Equipment
                  </label>
                  <select
                    id="lifelineDeviceSelect"
                    value={deviceType}
                    onChange={(e) =>
                      setDeviceType(e.target.value as MedicalLifelineRecord['medicalDevice'])
                    }
                    className="w-full px-3 py-1.5 text-xs bg-[#f9f9f7] border border-[#d6d7d9] rounded text-[#1b1b1b]"
                  >
                    <option value="Oxygen Concentrator">Oxygen Concentrator</option>
                    <option value="Ventilator / BiPAP">Ventilator / BiPAP</option>
                    <option value="Home Dialysis System">Home Dialysis System</option>
                    <option value="Powered Mobility & Heating Pump">
                      Powered Mobility & Heating Pump
                    </option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="lifelineFeederSelect"
                    className="block text-xs font-medium text-[#1b1b1b] mb-1"
                  >
                    Utility Substation Feeder Sector
                  </label>
                  <select
                    id="lifelineFeederSelect"
                    value={feederName}
                    onChange={(e) => setFeederName(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs bg-[#f9f9f7] border border-[#d6d7d9] rounded text-[#1b1b1b]"
                  >
                    <option value="Feeder 7B — North Lyndale (OUTAGE ACTIVE)">
                      Feeder 7B — North Lyndale (OUTAGE ACTIVE)
                    </option>
                    <option value="Feeder 4A — St. Anthony (Voltage Sag)">
                      Feeder 4A — St. Anthony (Voltage Sag)
                    </option>
                    <option value="Feeder 2C — Convention Microgrid Loop">
                      Feeder 2C — Convention Microgrid Loop
                    </option>
                  </select>
                </div>

                <div className="grid grid-cols-3 gap-2 font-mono">
                  <div>
                    <label
                      htmlFor="batteryHrsInput"
                      className="block text-[11px] font-sans text-[#3d4551] mb-1"
                    >
                      Battery (Hrs)
                    </label>
                    <input
                      id="batteryHrsInput"
                      type="number"
                      step="0.5"
                      min="0.5"
                      max="48"
                      value={batteryHours}
                      onChange={(e) => setBatteryHours(Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 text-xs bg-[#f9f9f7] border border-[#d6d7d9] rounded text-[#1b1b1b]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="etrHrsInput"
                      className="block text-[11px] font-sans text-[#3d4551] mb-1"
                    >
                      Grid ETR (Hrs)
                    </label>
                    <input
                      id="etrHrsInput"
                      type="number"
                      step="0.5"
                      min="0.5"
                      max="72"
                      value={etrHours}
                      onChange={(e) => setEtrHours(Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 text-xs bg-[#f9f9f7] border border-[#d6d7d9] rounded text-[#1b1b1b]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="indoorTempInput"
                      className="block text-[11px] font-sans text-[#3d4551] mb-1"
                    >
                      Indoor (°F)
                    </label>
                    <input
                      id="indoorTempInput"
                      type="number"
                      min="20"
                      max="80"
                      value={indoorTempF}
                      onChange={(e) => setIndoorTempF(Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 text-xs bg-[#f9f9f7] border border-[#d6d7d9] rounded text-[#1b1b1b]"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submittingLifeline}
                  className="w-full py-2 text-xs font-medium bg-[#3d6317] hover:bg-[#2d4a10] text-white rounded-md transition-colors"
                >
                  {submittingLifeline
                    ? 'Registering Lifeline...'
                    : 'Log Medical Power Lifeline to Triage Matrix'}
                </button>
              </form>

              <div className="pt-3 border-t border-[#d6d7d9] text-[11px] text-[#5b616b]">
                <strong>Safety Notice:</strong> If a power-dependent medical device battery is
                critically low and no backup is available, contact local emergency medical services
                immediately.
              </div>
            </div>
          </div>

          {/* Interactive Winter Thermodynamics & Indoor Heat-Loss Decay Simulator */}
          <div className="p-5 bg-white border border-[#d6d7d9] rounded-md space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#d6d7d9] pb-3">
              <div>
                <div className="text-xs font-mono text-[#3d4551]">
                  04C. Newtonian Thermal Envelope Decay &amp; NWS Wind-Chill Telemetry
                </div>
                <h2 className="text-base font-semibold text-[#1b1b1b] mt-0.5">
                  Interactive 36-Hour Outage Indoor Heat-Loss & Pipe-Freeze Survival Simulator
                </h2>
              </div>
              <span className="text-xs font-mono text-[#3d4551]">
                Time Constant τ = {heatLossSim.effectiveTauHours}h · Triage Priority Score:{' '}
                {triageCalc.score}/99
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
              <div className="lg:col-span-5 grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 bg-[#f9f9f7] border border-[#d6d7d9] rounded space-y-1">
                  <label className="block text-[#3d4551]">
                    Outdoor Temp:{' '}
                    <strong className="text-[#1b1b1b] font-mono">{simOutdoorTempF}°F</strong>
                  </label>
                  <input
                    type="range"
                    min="-30"
                    max="30"
                    value={simOutdoorTempF}
                    onChange={(e) => setSimOutdoorTempF(Number(e.target.value))}
                    className="w-full accent-zinc-200"
                  />
                </div>

                <div className="p-3 bg-[#f9f9f7] border border-[#d6d7d9] rounded space-y-1">
                  <label className="block text-[#3d4551]">
                    Wind Speed:{' '}
                    <strong className="text-[#1b1b1b] font-mono">{simWindMph} mph</strong>
                  </label>
                  <input
                    type="range"
                    min="0"
                    max="60"
                    value={simWindMph}
                    onChange={(e) => setSimWindMph(Number(e.target.value))}
                    className="w-full accent-zinc-200"
                  />
                </div>

                <div className="p-3 bg-[#f9f9f7] border border-[#d6d7d9] rounded space-y-1">
                  <label className="block text-[#3d4551]">
                    Start Indoor:{' '}
                    <strong className="text-[#1b1b1b] font-mono">{simInitialIndoorF}°F</strong>
                  </label>
                  <input
                    type="range"
                    min="50"
                    max="74"
                    value={simInitialIndoorF}
                    onChange={(e) => setSimInitialIndoorF(Number(e.target.value))}
                    className="w-full accent-zinc-200"
                  />
                </div>

                <div className="p-3 bg-[#f9f9f7] border border-[#d6d7d9] rounded space-y-1.5">
                  <label className="block text-[#3d4551]">Envelope Mitigation</label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSimSingleRoom((v) => !v)}
                      className={`px-2 py-1 rounded text-[11px] font-medium border ${
                        simSingleRoom
                          ? 'bg-[#3d6317] border-[#3d6317] text-white'
                          : 'bg-white border-[#d6d7d9] text-[#3d4551]'
                      }`}
                    >
                      1-Room Seal: {simSingleRoom ? 'ON' : 'OFF'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSimWindowBlankets((v) => !v)}
                      className={`px-2 py-1 rounded text-[11px] font-medium border ${
                        simWindowBlankets
                          ? 'bg-[#3d6317] border-[#3d6317] text-white'
                          : 'bg-white border-[#d6d7d9] text-[#3d4551]'
                      }`}
                    >
                      Blankets: {simWindowBlankets ? 'ON' : 'OFF'}
                    </button>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-7 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs font-mono tabular-nums">
                <div className="p-3.5 bg-[#f9f9f7] border border-[#d6d7d9] rounded space-y-1.5">
                  <div className="text-[11px] text-[#3d4551]">
                    NWS WIND CHILL: {frostbiteAssessment.windChillF}°F
                  </div>
                  <div className="font-sans font-semibold text-[#1b1b1b]">
                    Frostbite Tier: {frostbiteAssessment.riskTier}
                  </div>
                  <div className="text-[11px] text-[#946300]">
                    Exposed Skin Freeze:{' '}
                    {frostbiteAssessment.minutesToFrostbite
                      ? `~${frostbiteAssessment.minutesToFrostbite} mins`
                      : '>30 mins'}
                  </div>
                  <p className="font-sans text-[#3d4551] text-[11px] leading-relaxed">
                    {frostbiteAssessment.advisory}
                  </p>
                </div>

                <div className="p-3.5 bg-[#f9f9f7] border border-[#d6d7d9] rounded space-y-1.5">
                  <div className="text-[11px] text-[#3d4551]">
                    INDOOR TEMP AT +12H: {heatLossSim.tempAt12HoursF}°F
                  </div>
                  <div className="font-sans font-semibold text-[#1b1b1b]">
                    Pipe Freeze Threshold (32°F):{' '}
                    {heatLossSim.hoursTo32F !== null ? `${heatLossSim.hoursTo32F}h` : '>36h'}
                  </div>
                  <div className="text-[11px] text-[#1b1b1b]">
                    Hypothermia Threshold (50°F):{' '}
                    {heatLossSim.hoursTo50F !== null ? `${heatLossSim.hoursTo50F}h` : '>36h'}
                  </div>
                  <p className="font-sans text-[#3d4551] text-[11px] leading-relaxed">
                    Sealing one interior room and hanging window blankets extends thermal retention
                    τ to {heatLossSim.effectiveTauHours} hours.
                  </p>
                </div>

                <div className="p-3.5 bg-[#f9f9f7] border border-[#d6d7d9] rounded space-y-1.5">
                  <div className="text-[11px] text-[#3d6317]">
                    RESPONDER TRIAGE SCORE: {triageCalc.score} / 99
                  </div>
                  <div className="font-sans font-semibold text-[#1b1b1b]">
                    Recommended Unit: {triageCalc.recommendedUnitType}
                  </div>
                  <div className="text-[11px] text-[#1b1b1b]">
                    Plow Escort: {triageCalc.requiresPlowEscort ? 'YES (>10" Snow)' : 'No'} · ETA ~
                    {triageCalc.estimatedEtaMinutes}m
                  </div>
                  <p className="font-sans text-[#3d4551] text-[11px] leading-relaxed">
                    Automatically pairs rotary snowplow wings with paramedic 4x4 units when unplowed
                    snow depth exceeds 10 inches.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* 3-Column Winter Life-Safety & Structural Physics Engineering Suite: Pipe-Freeze, CO Hazard, and Roof Snow-Load */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
            {/* 1. Pipe-Freeze & Burst Countdown Model */}
            <div className="bg-white border border-[#d6d7d9] rounded-md p-5 flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="border-b border-[#d6d7d9] pb-2.5">
                  <div className="text-[11px] font-mono text-[#3d4551]">
                    04D. Plumbing Hydraulic Freeze Model
                  </div>
                  <h3 className="text-sm font-semibold text-[#1b1b1b] mt-0.5">
                    Pipe-Freeze Countdown & Faucet Drip Flow Rate
                  </h3>
                </div>

                <div className="space-y-2 text-xs">
                  <label className="block text-[#3d4551]">Plumbing Wall Cavity Placement</label>
                  <select
                    aria-label="Plumbing Wall Cavity Placement"
                    value={pipeLocation}
                    onChange={(e) =>
                      setPipeLocation(e.target.value as PipeFreezeInput['pipeLocation'])
                    }
                    className="w-full px-2.5 py-1.5 bg-[#f9f9f7] border border-[#d6d7d9] rounded text-[#1b1b1b]"
                  >
                    <option value="exterior_uninsulated">Exterior Uninsulated Wall Cavity</option>
                    <option value="crawlspace_basement">Unheated Crawlspace / Rim Joist</option>
                    <option value="interior_partition">Interior Partition Wall</option>
                  </select>

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setFaucetDripActive(!faucetDripActive)}
                      className={`px-2.5 py-1 rounded text-[11px] font-medium border ${
                        faucetDripActive
                          ? 'bg-[#3d6317] text-white border-[#3d6317]'
                          : 'bg-[#f9f9f7] text-[#3d4551] border-[#d6d7d9]'
                      }`}
                    >
                      Faucet Drip: {faucetDripActive ? 'ACTIVE' : 'OFF'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setCabinetDoorsOpen(!cabinetDoorsOpen)}
                      className={`px-2.5 py-1 rounded text-[11px] font-medium border ${
                        cabinetDoorsOpen
                          ? 'bg-[#3d6317] text-white border-[#3d6317]'
                          : 'bg-[#f9f9f7] text-[#3d4551] border-[#d6d7d9]'
                      }`}
                    >
                      Cabinets Open: {cabinetDoorsOpen ? 'YES' : 'NO'}
                    </button>
                  </div>
                </div>
              </div>

              <div className="p-3.5 bg-[#f9f9f7] border border-[#d6d7d9] rounded space-y-1.5 text-xs font-mono">
                <div className="flex items-center justify-between">
                  <span className="text-[#3d4551]">
                    Cavity Temp: {pipePrediction.estimatedWallCavityTempF}°F
                  </span>
                  <span
                    className={
                      pipePrediction.riskTier === 'Critical Burst Imminent'
                        ? 'text-[#c31c2e] font-semibold'
                        : pipePrediction.riskTier === 'Watch'
                        ? 'text-[#946300] font-semibold'
                        : 'text-[#3d6317] font-semibold'
                    }
                  >
                    {pipePrediction.riskTier}
                  </span>
                </div>
                <div className="text-[#1b1b1b] font-sans font-medium">
                  Required Drip Rate: {pipePrediction.recommendedDripMlPerMin} mL/min
                  {pipePrediction.hoursToIceNucleation !== null
                    ? ` · Ice Nucleation in ~${pipePrediction.hoursToIceNucleation}h`
                    : ''}
                </div>
                <p className="text-[11px] font-sans text-[#3d4551] leading-relaxed">
                  {pipePrediction.advisory}
                </p>
              </div>
            </div>

            {/* 2. Carbon Monoxide (CO) & Backup Generator Safety Matrix */}
            <div className="bg-white border border-[#d6d7d9] rounded-md p-5 flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="border-b border-[#d6d7d9] pb-2.5">
                  <div className="text-[11px] font-mono text-[#3d4551]">
                    04E. Public Health Toxicology Matrix
                  </div>
                  <h3 className="text-sm font-semibold text-[#1b1b1b] mt-0.5">
                    Carbon Monoxide (CO) & Backup Generator Safety Checker
                  </h3>
                </div>

                <div className="space-y-2 text-xs">
                  <label className="block text-[#3d4551]">Backup Heating / Power Source</label>
                  <select
                    aria-label="Backup Heating or Power Source"
                    value={coHeatingSource}
                    onChange={(e) =>
                      setCoHeatingSource(e.target.value as CarbonMonoxideInput['heatingSource'])
                    }
                    className="w-full px-2.5 py-1.5 bg-[#f9f9f7] border border-[#d6d7d9] rounded text-[#1b1b1b]"
                  >
                    <option value="portable_generator">Portable Gasoline/Propane Generator</option>
                    <option value="gas_furnace_deep_snow">
                      Natural Gas Furnace in Deep Snowdrift
                    </option>
                    <option value="propane_kerosene_heater">
                      Indoor Propane / Kerosene Heater
                    </option>
                    <option value="electric_only">Battery Power Station Only (Zero Exhaust)</option>
                  </select>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-[#3d4551]">
                      Generator Outdoor Setback:{' '}
                      <strong className="text-[#1b1b1b] font-mono">{generatorSetbackFeet} ft</strong>
                    </span>
                    <input
                      type="range"
                      min="0"
                      max="35"
                      value={generatorSetbackFeet}
                      onChange={(e) => setGeneratorSetbackFeet(Number(e.target.value))}
                      className="w-28 accent-zinc-200"
                    />
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setExteriorFlueCleared(!exteriorFlueCleared)}
                      className={`px-2 py-1 rounded text-[11px] font-medium border ${
                        exteriorFlueCleared
                          ? 'bg-[#3d6317] text-white border-[#3d6317]'
                          : 'bg-[#f9f9f7] text-[#3d4551] border-[#d6d7d9]'
                      }`}
                    >
                      Flue Cleared: {exteriorFlueCleared ? 'YES' : 'BLOCKED'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setCoAlarmsTested(!coAlarmsTested)}
                      className={`px-2 py-1 rounded text-[11px] font-medium border ${
                        coAlarmsTested
                          ? 'bg-[#3d6317] text-white border-[#3d6317]'
                          : 'bg-[#f9f9f7] text-[#3d4551] border-[#d6d7d9]'
                      }`}
                    >
                      CO Alarms: {coAlarmsTested ? 'TESTED' : 'UNTESTED'}
                    </button>
                  </div>
                </div>
              </div>

              <div className="p-3.5 bg-[#f9f9f7] border border-[#d6d7d9] rounded space-y-1.5 text-xs font-mono">
                <div className="flex items-center justify-between">
                  <span className="text-[#3d4551]">CO Hazard Level</span>
                  <span
                    className={
                      coAssessment.riskTier.includes('Lethal')
                        ? 'text-[#c31c2e] font-semibold'
                        : coAssessment.riskTier.includes('Elevated')
                        ? 'text-[#946300] font-semibold'
                        : 'text-[#3d6317] font-semibold'
                    }
                  >
                    {coAssessment.riskTier}
                  </span>
                </div>
                <div className="text-[11px] text-[#1b1b1b]">
                  {coAssessment.estimatedCoPpmCategory}
                </div>
                <p className="text-[11px] font-sans text-[#3d4551] leading-relaxed">
                  {coAssessment.requiredActions[0]}
                </p>
                <p className="text-[10px] font-sans text-[#5b616b] leading-snug">
                  Note: {coAssessment.methodology.limitations[0]}
                </p>
              </div>
            </div>

            {/* 3. Structural Roof Snow-Load Estimator */}
            <div className="bg-white border border-[#d6d7d9] rounded-md p-5 flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="border-b border-[#d6d7d9] pb-2.5">
                  <div className="text-[11px] font-mono text-[#3d4551]">
                    04F. Structural Snow-Load Calculator (Illustrative Reference)
                  </div>
                  <h3 className="text-sm font-semibold text-[#1b1b1b] mt-0.5">
                    Roof Snow &amp; Ice-Crust Structural Load (PSF)
                  </h3>
                </div>

                <div className="space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[#3d4551]">
                      Roof Snow Depth:{' '}
                      <strong className="text-[#1b1b1b] font-mono">{roofSnowDepthIn}&Prime;</strong>
                    </span>
                    <input
                      type="range"
                      min="2"
                      max="36"
                      value={roofSnowDepthIn}
                      onChange={(e) => setRoofSnowDepthIn(Number(e.target.value))}
                      className="w-28 accent-zinc-200"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <select
                      aria-label="Snowpack Density Type"
                      value={roofSnowPackType}
                      onChange={(e) =>
                        setRoofSnowPackType(e.target.value as RoofSnowLoadInput['snowPackType'])
                      }
                      className="px-2 py-1.5 bg-[#f9f9f7] border border-[#d6d7d9] rounded text-[#1b1b1b]"
                    >
                      <option value="fresh_powder">Fresh Powder (0.65 psf/in)</option>
                      <option value="settled_pack">Settled Pack (1.45 psf/in)</option>
                      <option value="wet_rain_on_snow">Rain-on-Snow (2.35 psf/in)</option>
                      <option value="ice_crust_layered">Layered Ice (3.10 psf/in)</option>
                    </select>

                    <select
                      aria-label="Roof Structure Class"
                      value={roofStructure}
                      onChange={(e) =>
                        setRoofStructure(e.target.value as RoofSnowLoadInput['roofStructure'])
                      }
                      className="px-2 py-1.5 bg-[#f9f9f7] border border-[#d6d7d9] rounded text-[#1b1b1b]"
                    >
                      <option value="pitched_residential">Pitched Residential (40 psf)</option>
                      <option value="flat_commercial_span">Flat Commercial Span (30 psf)</option>
                      <option value="aging_manufactured">Aging / Manufactured (20 psf)</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="p-3.5 bg-[#f9f9f7] border border-[#d6d7d9] rounded space-y-1.5 text-xs font-mono">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#1b1b1b]">
                    Load: {roofAssessment.estimatedLoadPsf} / {roofAssessment.designLimitPsf} psf (
                    {roofAssessment.utilizationPct}%)
                  </span>
                  <span
                    className={
                      roofAssessment.riskTier === 'Critical Structural Overload'
                        ? 'text-[#c31c2e] font-semibold'
                        : roofAssessment.riskTier.includes('Caution')
                        ? 'text-[#946300] font-semibold'
                        : 'text-[#3d6317] font-semibold'
                    }
                  >
                    {roofAssessment.riskTier}
                  </span>
                </div>
                <div className="w-full h-1.5 bg-white rounded overflow-hidden">
                  <div
                    className={`h-full ${
                      roofAssessment.utilizationPct >= 90
                        ? 'bg-[#c95b5b]'
                        : roofAssessment.utilizationPct >= 65
                        ? 'bg-[#c8934b]'
                        : 'bg-[#65a386]'
                    }`}
                    style={{ width: `${Math.min(100, roofAssessment.utilizationPct)}%` }}
                  />
                </div>
                <p className="text-[11px] font-sans text-[#3d4551] leading-relaxed">
                  {roofAssessment.advisory}
                </p>
                <p className="text-[10px] font-sans text-[#5b616b] leading-snug">
                  Note: {roofAssessment.methodology.limitations[0]}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
