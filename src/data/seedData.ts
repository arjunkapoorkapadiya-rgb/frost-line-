import { IncidentCategory, SeverityTier } from '../utils/winterPhysics';

export interface SectorNode {
  id: string;
  name: string;
  gridStatus: ' energized' | 'load_shedding' | 'substation_fault';
  snowDepthInches: number;
  plowStatus: 'Cleared' | 'Plowing Active' | 'Blocked - Drift';
  ambientTempF: number;
  windSpeedMph: number;
  householdsWithoutPower: number;
  coordinates: { x: number; y: number };
}

export interface EmergencyIncident {
  id: string;
  reportedAt: string;
  callerName: string;
  address: string;
  sectorId: string;
  category: IncidentCategory;
  categoryLabel: string;
  currentTempF: number;
  thermalDecayPerHourF: number;
  occupantsCount: number;
  hasMedicalDeviceDependency: boolean;
  hasVulnerableOccupants: boolean;
  snowDepthInches: number;
  roadCleared: boolean;
  requiresPlowEscort: boolean;
  triageScore: number;
  severity: SeverityTier;
  status: 'Queued' | 'En Route' | 'On Scene' | 'Resolved';
  assignedUnitId: string | null;
  notes: string;
  mapPos: { x: number; y: number };
}

export interface ResponderUnit {
  id: string;
  callsign: string;
  type: 'Heavy Plow + Paramedic Rescue' | 'Paramedic 4x4 Unit' | 'Hazmat & Fire Engine' | 'Community Mobile Warming Van';
  sectorId: string;
  status: 'Available' | 'Deployed' | 'Refueling';
  assignedIncidentId: string | null;
  crewCount: number;
  equipmentSummary: string;
}

export interface WarmingShelter {
  id: string;
  name: string;
  address: string;
  sectorId: string;
  currentOccupancy: number;
  maxCapacity: number;
  powerSource: 'Grid + Diesel Microgrid' | 'Diesel Generator Active' | 'Solar + Battery Bank';
  fuelHoursRemaining: number;
  medicalCotsAvailable: number;
  petFriendly: boolean;
  hotMealsStock: number;
  status: 'Open - Accepting' | 'Near Capacity' | 'Medical Priority Only';
}

export interface MutualAidRequest {
  id: string;
  residentName: string;
  neighborhood: string;
  sectorId: string;
  requestType: 'Prescription & Oxygen Delivery' | 'Driveway Medical Egress Clearing' | 'Auxiliary Heater & Blankets' | 'Generator Fuel & Carbon Monoxide Detector' | 'Senior Wellness Check-In';
  urgency: 'High' | 'Standard';
  distanceMiles: number;
  description: string;
  status: 'Open' | 'Claimed by Volunteer' | 'Completed';
  claimedBy: string | null;
  postedAgo: string;
}

export interface SurvivalChecklistItem {
  id: string;
  phase: 'Before the Blizzard' | 'During Grid Failure' | 'Vehicle Winter Stranding';
  title: string;
  detail: string;
  completed: boolean;
}

export const INITIAL_SECTORS: SectorNode[] = [
  {
    id: 'SEC-NORTH',
    name: 'North Ridge & Highland Basin',
    gridStatus: 'substation_fault',
    snowDepthInches: 19,
    plowStatus: 'Blocked - Drift',
    ambientTempF: -12,
    windSpeedMph: 34,
    householdsWithoutPower: 1420,
    coordinates: { x: 240, y: 115 },
  },
  {
    id: 'SEC-WEST',
    name: 'Westbrook Industrial & River Valley',
    gridStatus: 'load_shedding',
    snowDepthInches: 14,
    plowStatus: 'Plowing Active',
    ambientTempF: -8,
    windSpeedMph: 28,
    householdsWithoutPower: 610,
    coordinates: { x: 145, y: 245 },
  },
  {
    id: 'SEC-CENTRAL',
    name: 'Civic Core & Hospital Corridor',
    gridStatus: ' energized',
    snowDepthInches: 8,
    plowStatus: 'Cleared',
    ambientTempF: -5,
    windSpeedMph: 21,
    householdsWithoutPower: 45,
    coordinates: { x: 350, y: 225 },
  },
  {
    id: 'SEC-EAST',
    name: 'East Pine Terrace & Senior Commons',
    gridStatus: 'substation_fault',
    snowDepthInches: 16,
    plowStatus: 'Plowing Active',
    ambientTempF: -10,
    windSpeedMph: 31,
    householdsWithoutPower: 980,
    coordinates: { x: 525, y: 175 },
  },
  {
    id: 'SEC-SOUTH',
    name: 'South Interstate 94 & Timberline',
    gridStatus: 'load_shedding',
    snowDepthInches: 22,
    plowStatus: 'Blocked - Drift',
    ambientTempF: -14,
    windSpeedMph: 38,
    householdsWithoutPower: 830,
    coordinates: { x: 425, y: 345 },
  },
];

export const INITIAL_INCIDENTS: EmergencyIncident[] = [
  {
    id: 'INC-4091',
    reportedAt: '07:04 AM',
    callerName: 'Margaret Vance',
    address: '842 Highland Crest Rd',
    sectorId: 'SEC-NORTH',
    category: 'medical_life_safety',
    categoryLabel: 'Oxygen Concentrator Battery Critical',
    currentTempF: 38,
    thermalDecayPerHourF: 3.4,
    occupantsCount: 2,
    hasMedicalDeviceDependency: true,
    hasVulnerableOccupants: true,
    snowDepthInches: 19,
    roadCleared: false,
    requiresPlowEscort: true,
    triageScore: 96,
    severity: 'Critical',
    status: 'Queued',
    assignedUnitId: null,
    notes: 'Home power out 9 hours. Home oxygen backup battery has 25 minutes remaining; driveway drifted with 19-inch snowpack.',
    mapPos: { x: 165, y: 82 },
  },
  {
    id: 'INC-4089',
    reportedAt: '06:51 AM',
    callerName: 'Arthur Pendelton',
    address: '119 East Pine Senior Court #4B',
    sectorId: 'SEC-EAST',
    category: 'carbon_monoxide_hazard',
    categoryLabel: 'CO Alarm & Indoor Generator Exhaust',
    currentTempF: 44,
    thermalDecayPerHourF: 2.1,
    occupantsCount: 4,
    hasMedicalDeviceDependency: false,
    hasVulnerableOccupants: true,
    snowDepthInches: 16,
    roadCleared: true,
    requiresPlowEscort: false,
    triageScore: 88,
    severity: 'Critical',
    status: 'Queued',
    assignedUnitId: null,
    notes: 'CO detector reading 140 ppm after neighbor ran portable propane heater near air intake. Residents evacuating to lobby.',
    mapPos: { x: 598, y: 128 },
  },
  {
    id: 'INC-4087',
    reportedAt: '06:38 AM',
    callerName: 'Devon Kowalski',
    address: 'I-94 Northbound Milepost 18.4',
    sectorId: 'SEC-SOUTH',
    category: 'stranded_motorist',
    categoryLabel: 'Multi-Vehicle Whiteout Stranding',
    currentTempF: 18,
    thermalDecayPerHourF: 6.5,
    occupantsCount: 5,
    hasMedicalDeviceDependency: false,
    hasVulnerableOccupants: true,
    snowDepthInches: 22,
    roadCleared: false,
    requiresPlowEscort: true,
    triageScore: 84,
    severity: 'Critical',
    status: 'En Route',
    assignedUnitId: 'UNIT-PLOW-01',
    notes: 'Two sedans and a delivery van trapped behind jackknifed trailer. Infant on board; vehicle fuel nearly depleted.',
    mapPos: { x: 505, y: 360 },
  },
  {
    id: 'INC-4084',
    reportedAt: '06:19 AM',
    callerName: 'Sonia Al-Mansoor',
    address: '310 Westbrook Mill Ln',
    sectorId: 'SEC-WEST',
    category: 'grid_outage_hypothermia',
    categoryLabel: 'Sub-Freezing Indoor Pipe & Thermal Drop',
    currentTempF: 41,
    thermalDecayPerHourF: 2.8,
    occupantsCount: 3,
    hasMedicalDeviceDependency: false,
    hasVulnerableOccupants: true,
    snowDepthInches: 14,
    roadCleared: true,
    requiresPlowEscort: false,
    triageScore: 68,
    severity: 'Urgent',
    status: 'Queued',
    assignedUnitId: null,
    notes: 'Uninsulated 1940s frame duplex without power since midnight. Elderly grandmother shivering; needs transport to Civic Warming Center.',
    mapPos: { x: 82, y: 295 },
  },
  {
    id: 'INC-4081',
    reportedAt: '05:55 AM',
    callerName: 'Lucas Lindqvist',
    address: '605 Timberline Supply Depot',
    sectorId: 'SEC-SOUTH',
    category: 'structural_snow_load',
    categoryLabel: 'Roof Truss Deflection & Gas Line Strain',
    currentTempF: 31,
    thermalDecayPerHourF: 1.5,
    occupantsCount: 1,
    hasMedicalDeviceDependency: false,
    hasVulnerableOccupants: false,
    snowDepthInches: 22,
    roadCleared: true,
    requiresPlowEscort: false,
    triageScore: 54,
    severity: 'Urgent',
    status: 'Queued',
    assignedUnitId: null,
    notes: 'Heavy wet snow drift over flat steel roof causing audible truss popping near main gas meter shutoff.',
    mapPos: { x: 335, y: 345 },
  },
  {
    id: 'INC-4076',
    reportedAt: '05:32 AM',
    callerName: 'Hannah Cho',
    address: '214 Civic Boulevard Apt 2A',
    sectorId: 'SEC-CENTRAL',
    category: 'grid_outage_hypothermia',
    categoryLabel: 'Localized Transformer Fuse Outage',
    currentTempF: 53,
    thermalDecayPerHourF: 1.2,
    occupantsCount: 2,
    hasMedicalDeviceDependency: false,
    hasVulnerableOccupants: false,
    snowDepthInches: 8,
    roadCleared: true,
    requiresPlowEscort: false,
    triageScore: 38,
    severity: 'Monitoring',
    status: 'Queued',
    assignedUnitId: null,
    notes: 'Indoor temperature holding at 53°F; residents sealed in south bedroom with thermal blankets awaiting utility line crew.',
    mapPos: { x: 285, y: 185 },
  },
];

export const INITIAL_UNITS: ResponderUnit[] = [
  {
    id: 'UNIT-PLOW-01',
    callsign: 'Blizzard-1 (Rotary Plow + ALS Medic)',
    type: 'Heavy Plow + Paramedic Rescue',
    sectorId: 'SEC-SOUTH',
    status: 'Deployed',
    assignedIncidentId: 'INC-4087',
    crewCount: 4,
    equipmentSummary: 'Oshkosh V-Plow, Cardiac Defibrillator, 4x Portable Oxygen Cylinders, Thermal Extrication Litters',
  },
  {
    id: 'UNIT-PLOW-02',
    callsign: 'Blizzard-2 (Heavy Plow + Rescue)',
    type: 'Heavy Plow + Paramedic Rescue',
    sectorId: 'SEC-NORTH',
    status: 'Available',
    assignedIncidentId: null,
    crewCount: 4,
    equipmentSummary: 'Front-Mount Wing Plow, High-Output Alternator, Portable Battery Inverter, Hypothermia Rewarming Packs',
  },
  {
    id: 'UNIT-EMS-04',
    callsign: 'Medic-4 (Tracked 4x4 Ambulance)',
    type: 'Paramedic 4x4 Unit',
    sectorId: 'SEC-CENTRAL',
    status: 'Available',
    assignedIncidentId: null,
    crewCount: 3,
    equipmentSummary: 'Chained 4x4 Chassis, Heated IV Fluid Warmer, Ventilator, Pediatric Thermal Incubator',
  },
  {
    id: 'UNIT-FIRE-07',
    callsign: 'Engine-7 (Hazmat & Structural)',
    type: 'Hazmat & Fire Engine',
    sectorId: 'SEC-EAST',
    status: 'Available',
    assignedIncidentId: null,
    crewCount: 5,
    equipmentSummary: 'Multi-Gas CO/Natural Gas Sensors, Positive Pressure Ventilation Fans, Roof Shoring Struts',
  },
  {
    id: 'UNIT-WARM-03',
    callsign: 'Resilience-3 (Mobile Warming Transit)',
    type: 'Community Mobile Warming Van',
    sectorId: 'SEC-WEST',
    status: 'Available',
    assignedIncidentId: null,
    crewCount: 2,
    equipmentSummary: '14-Passenger Wheelchair-Accessible Coach, 6kW Auxiliary Diesel Heater, Mylar Blankets & Hot Rations',
  },
];

export const INITIAL_SHELTERS: WarmingShelter[] = [
  {
    id: 'SHL-01',
    name: 'Civic Memorial Gymnasium & Microgrid Hub',
    address: '100 Civic Center Plaza',
    sectorId: 'SEC-CENTRAL',
    currentOccupancy: 142,
    maxCapacity: 220,
    powerSource: 'Grid + Diesel Microgrid',
    fuelHoursRemaining: 96,
    medicalCotsAvailable: 18,
    petFriendly: true,
    hotMealsStock: 640,
    status: 'Open - Accepting',
  },
  {
    id: 'SHL-02',
    name: 'East Pine Lutheran Community Hall',
    address: '490 East Pine Pkwy',
    sectorId: 'SEC-EAST',
    currentOccupancy: 114,
    maxCapacity: 125,
    powerSource: 'Diesel Generator Active',
    fuelHoursRemaining: 42,
    medicalCotsAvailable: 3,
    petFriendly: false,
    hotMealsStock: 210,
    status: 'Near Capacity',
  },
  {
    id: 'SHL-03',
    name: 'North Ridge Firehouse Auxiliary Annex',
    address: '710 Highland Rd',
    sectorId: 'SEC-NORTH',
    currentOccupancy: 78,
    maxCapacity: 90,
    powerSource: 'Diesel Generator Active',
    fuelHoursRemaining: 31,
    medicalCotsAvailable: 9,
    petFriendly: true,
    hotMealsStock: 185,
    status: 'Medical Priority Only',
  },
  {
    id: 'SHL-04',
    name: 'Westbrook High School Fieldhouse',
    address: '250 River Valley Way',
    sectorId: 'SEC-WEST',
    currentOccupancy: 88,
    maxCapacity: 180,
    powerSource: 'Solar + Battery Bank',
    fuelHoursRemaining: 64,
    medicalCotsAvailable: 14,
    petFriendly: true,
    hotMealsStock: 490,
    status: 'Open - Accepting',
  },
];

export const INITIAL_MUTUAL_AID: MutualAidRequest[] = [
  {
    id: 'AID-201',
    residentName: 'Clara & Walter J.',
    neighborhood: 'Highland Basin',
    sectorId: 'SEC-NORTH',
    requestType: 'Prescription & Oxygen Delivery',
    urgency: 'High',
    distanceMiles: 0.8,
    description: 'Need insulin refill picked up from Civic Pharmacy and delivered via 4WD or snowmobile to 774 Birch Ln.',
    status: 'Open',
    claimedBy: null,
    postedAgo: '14m ago',
  },
  {
    id: 'AID-202',
    residentName: 'St. Jude Senior Duplexes',
    neighborhood: 'East Pine Terrace',
    sectorId: 'SEC-EAST',
    requestType: 'Driveway Medical Egress Clearing',
    urgency: 'High',
    distanceMiles: 1.2,
    description: '4-foot plow berm blocking wheelchair ramp and dialysis transport van access for 3 residents.',
    status: 'Open',
    claimedBy: null,
    postedAgo: '26m ago',
  },
  {
    id: 'AID-203',
    residentName: 'Mateo Rivera Family',
    neighborhood: 'Westbrook Valley',
    sectorId: 'SEC-WEST',
    requestType: 'Auxiliary Heater & Blankets',
    urgency: 'Standard',
    distanceMiles: 1.5,
    description: 'Furnace igniter failed; family with two toddlers needs UL-listed indoor-safe battery power station or wool blankets.',
    status: 'Open',
    claimedBy: null,
    postedAgo: '41m ago',
  },
  {
    id: 'AID-204',
    residentName: 'Nora Lindholm',
    neighborhood: 'Timberline South',
    sectorId: 'SEC-SOUTH',
    requestType: 'Generator Fuel & Carbon Monoxide Detector',
    urgency: 'High',
    distanceMiles: 2.3,
    description: 'Sump pump and well heater running on 5-gallon backup generator; need 5 gal stabilized fuel and spare battery CO alarm.',
    status: 'Claimed by Volunteer',
    claimedBy: 'Marcus T. (4x4 Volunteer #19)',
    postedAgo: '55m ago',
  },
];

export const INITIAL_CHECKLIST: SurvivalChecklistItem[] = [
  {
    id: 'CHK-1',
    phase: 'Before the Blizzard',
    title: 'Designate & Seal One Interior Micro-Climate Room',
    detail: 'Choose an interior room with minimal exterior wall exposure. Hang heavy blankets over windows and roll towels along door thresholds.',
    completed: true,
  },
  {
    id: 'CHK-2',
    phase: 'Before the Blizzard',
    title: 'Stage 72-Hour Water & Non-Cooking Caloric Rations',
    detail: 'Store 1 gallon of water per person per day indoors away from exterior walls so jugs do not freeze solid.',
    completed: true,
  },
  {
    id: 'CHK-3',
    phase: 'During Grid Failure',
    title: 'Open Faucet Trickle & Under-Sink Cabinet Doors',
    detail: 'When indoor temperature drops below 45°F, keep cold/hot taps dripping slightly and open cabinet doors to prevent pipe rupture.',
    completed: false,
  },
  {
    id: 'CHK-4',
    phase: 'During Grid Failure',
    title: 'Verify Carbon Monoxide Detector Battery & Vent Clearances',
    detail: 'Ensure exterior furnace/dryer exhaust vents are dug out from snowdrifts to prevent lethal CO backdrafting.',
    completed: false,
  },
  {
    id: 'CHK-5',
    phase: 'During Grid Failure',
    title: 'Charge Medical Devices & Register on Sector Priority Ledger',
    detail: 'Set phones to Low Power Mode and register oxygen concentrators, CPAPs, or refrigerated biologics with Frostline triage.',
    completed: false,
  },
  {
    id: 'CHK-6',
    phase: 'Vehicle Winter Stranding',
    title: 'Clear Tailpipe Every 30 Minutes While Running Engine for Heat',
    detail: 'Run vehicle heater 10 minutes per hour only after verifying the exhaust pipe is completely free of snow blockage.',
    completed: false,
  },
];
