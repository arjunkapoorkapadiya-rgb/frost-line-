import { IncidentSubmissionInput, UserRole } from './frostguardLogic';

export type DemoStepId = 'intake' | 'triage' | 'plow' | 'shelter';

export interface LiveStormDemoStep {
  index: number;
  id: DemoStepId;
  timeWindow: string;
  role: UserRole;
  targetView: 'report' | 'incidents' | 'plowgrid' | 'community';
  title: string;
  summary: string;
  actionLabel: string;
  completedDetail: string;
}

export const LIVE_STORM_DEMO_STEPS: LiveStormDemoStep[] = [
  {
    index: 0,
    id: 'intake',
    timeWindow: '0–15s',
    role: 'Citizen',
    targetView: 'report',
    title: 'Citizen Reports Medical Power Outage',
    summary:
      'Switch to Citizen role, open Hazard Intake, and submit a privacy-masked medical blackout report on Feeder 4B (100-block redaction + live server persistence).',
    actionLabel: 'Submit Live Hazard Report',
    completedDetail:
      'Submitted live medical power outage incident into the persistent queue and SHA-256 audit chain.',
  },
  {
    index: 1,
    id: 'triage',
    timeWindow: '15–30s',
    role: 'Responder',
    targetView: 'incidents',
    title: 'Responder Verifies & Dispatches Crew',
    summary:
      'Authenticate as Responder, open Incident Triage, verify the incoming medical outage, and dispatch Rescue Squad 4 with mobile battery reserve.',
    actionLabel: 'Verify & Dispatch Crew',
    completedDetail:
      'Verified incident under Responder RBAC and assigned Rescue Squad 4 & Mobile Battery Unit.',
  },
  {
    index: 2,
    id: 'plow',
    timeWindow: '30–45s',
    role: 'Responder',
    targetView: 'plowgrid',
    title: '511 Snowplow Sweep Clears Access Corridor',
    summary:
      'Open the 3D 511 Snowplow Digital Twin and dispatch a live pre-wet MgCl2 brine & plow sweep on I-94 North Corridor to restore ambulance passability.',
    actionLabel: 'Dispatch 511 Plow Sweep',
    completedDetail:
      'Dispatched 511 snowplow & brine sweep on PLOW-01, raising corridor passability index live.',
  },
  {
    index: 3,
    id: 'shelter',
    timeWindow: '45–60s',
    role: 'Administrator',
    targetView: 'community',
    title: 'Warming Shelter & Multilingual Alert Broadcast',
    summary:
      'Switch to Administrator, open Mutual Aid & Warming Shelters, and broadcast a live shelter berth & oxygen-charging alert across all connected clients.',
    actionLabel: 'Publish Shelter Alert',
    completedDetail:
      'Published live warming-shelter & medical charging alert across SSE clients and locked audit trail.',
  },
];

export const LIVE_STORM_DEMO_INCIDENT: IncidentSubmissionInput = {
  title: 'Substation Feeder 4B Outage — Home Oxygen Concentrator (2h Battery)',
  category: 'People requiring assistance',
  severity: 'Critical',
  locationName: '1400 Block N Lyndale Ave & Plymouth Ave N (North Sector)',
  lat: 44.9912,
  lng: -93.2881,
  description:
    'Live blizzard demo intake: Feeder 4B lost power during -18F wind chill. Resident relies on home oxygen concentrator with 2 hours remaining battery; access street drifted.',
  photoCaption: 'Live Storm Demo — North Sector Feeder 4B Outage',
};

export interface LiveStormDemoState {
  active: boolean;
  currentStepIndex: number;
  completedStepIds: DemoStepId[];
  createdIncidentId: string | null;
  runningAction: boolean;
  autoPlay: boolean;
  elapsedSeconds: number;
  lastOutcome: string | null;
}

export function createInitialDemoState(): LiveStormDemoState {
  return {
    active: false,
    currentStepIndex: 0,
    completedStepIds: [],
    createdIncidentId: null,
    runningAction: false,
    autoPlay: false,
    elapsedSeconds: 0,
    lastOutcome: null,
  };
}

export function getNextPendingDemoStep(state: LiveStormDemoState): LiveStormDemoStep | null {
  for (const step of LIVE_STORM_DEMO_STEPS) {
    if (!state.completedStepIds.includes(step.id)) {
      return step;
    }
  }
  return null;
}

export function isDemoComplete(state: LiveStormDemoState): boolean {
  return LIVE_STORM_DEMO_STEPS.every((s) => state.completedStepIds.includes(s.id));
}

export function markDemoStepCompleted(
  state: LiveStormDemoState,
  stepId: DemoStepId,
  outcome: string,
  createdIncidentId?: string | null
): LiveStormDemoState {
  const completedStepIds = state.completedStepIds.includes(stepId)
    ? state.completedStepIds
    : [...state.completedStepIds, stepId];
  const nextStep = LIVE_STORM_DEMO_STEPS.find((s) => !completedStepIds.includes(s.id));
  return {
    ...state,
    completedStepIds,
    currentStepIndex: nextStep ? nextStep.index : LIVE_STORM_DEMO_STEPS.length - 1,
    createdIncidentId: createdIncidentId ?? state.createdIncidentId,
    runningAction: false,
    lastOutcome: outcome,
  };
}

export function formatDemoTimer(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
