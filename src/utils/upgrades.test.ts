import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cloudIncidentToRecord,
  mapAssistanceToCloudPayload,
  mapIncidentToCloudPayload,
  mergeCloudAndServerAssistance,
  mergeCloudAndServerIncidents,
} from './cloudSync';
import {
  createInitialDemoState,
  formatDemoTimer,
  getNextPendingDemoStep,
  isDemoComplete,
  LIVE_STORM_DEMO_STEPS,
  markDemoStepCompleted,
} from './liveStormDemo';
import { AssistanceRequest, IncidentRecord } from './frostguardLogic';

test('mergeCloudAndServerIncidents restores cloud incidents after container restart and prefers advanced workflow state', () => {
  const serverInc: IncidentRecord = {
    id: 'FG-INC-1001',
    title: 'Feeder 4B Outage',
    category: 'Power outages',
    severity: 'High',
    status: 'Submitted',
    verified: false,
    locationName: '1400 Block N Lyndale Ave',
    lat: 44.99,
    lng: -93.28,
    description: 'Outage reported',
    reportedBy: 'Citizen',
    assignedTeam: null,
    reportedAt: '2026-12-12T10:00:00.000Z',
    createdAtIso: '2026-12-12T10:00:00.000Z',
    corroboratedByCount: 2,
    dataOrigin: 'User-Submitted',
    updates: [],
  };

  const cloudDocs = [
    {
      ...mapIncidentToCloudPayload(
        { ...serverInc, status: 'Assigned', verified: true, assignedTeam: 'Rescue Squad 4' },
        'uid-123'
      ),
    },
    {
      id: 'FG-INC-CLOUD-9',
      title: 'Restored Cloud Blackout',
      category: 'People requiring assistance',
      severity: 'critical' as const,
      status: 'verified' as const,
      locationName: '900 Block Broadway NE',
      lat: 44.999,
      lng: -93.25,
      description: 'Persisted before container cold start',
      reporterId: 'uid-456',
      reporterName: 'Resident A',
      verified: true,
      assignedTeam: 'Plow Unit P-12',
      createdAt: '2026-12-12T11:00:00.000Z',
    },
  ];

  const merged = mergeCloudAndServerIncidents([serverInc], cloudDocs);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].id, 'FG-INC-CLOUD-9');
  assert.equal(merged[0].verified, true);
  assert.equal(merged[0].assignedTeam, 'Plow Unit P-12');

  const upgraded = merged.find((i) => i.id === 'FG-INC-1001');
  assert.ok(upgraded);
  assert.equal(upgraded.status, 'Assigned');
  assert.equal(upgraded.verified, true);
  assert.equal(upgraded.assignedTeam, 'Rescue Squad 4');
  assert.equal(upgraded.corroboratedByCount, 2);
});

test('cloudIncidentToRecord and mergeCloudAndServerAssistance preserve valid categories and fields', () => {
  const rec = cloudIncidentToRecord({
    id: 'FG-INC-77',
    title: 'Drifted Highway Ramp',
    category: 'Unknown Custom Category',
    severity: 'high',
    status: 'in_progress',
    locationName: 'I-94 Exit 231',
    lat: 44.98,
    lng: -93.27,
    description: 'Two vehicles stuck',
    reporterId: 'uid-1',
    createdAt: '2026-12-12T08:00:00.000Z',
  });
  assert.equal(rec.category, 'Other winter-related hazards');
  assert.equal(rec.verified, true);
  assert.equal(rec.status, 'In progress');

  const serverReq: AssistanceRequest = {
    id: 'FG-AID-1',
    category: 'Checking on isolated neighbors',
    title: 'Clear front steps',
    description: 'Elderly neighbor needs path cleared',
    requesterDisplayName: 'Neighbor',
    approximateLocation: '200 Block Oak St',
    lat: 44.98,
    lng: -93.26,
    urgency: 'Elevated',
    status: 'Open',
    assignedVolunteers: [],
    moderationVerified: false,
    createdAt: '2026-12-12T09:00:00.000Z',
    safetyNotice: 'Public block reference only.',
    dataOrigin: 'User-Submitted',
  };
  const cloudPayload = mapAssistanceToCloudPayload(
    {
      ...serverReq,
      id: 'FG-AID-CLOUD-2',
      status: 'Volunteer Interested',
      assignedVolunteers: ['Alex'],
    },
    'uid-req-1'
  );
  const mergedAid = mergeCloudAndServerAssistance([serverReq], [cloudPayload]);
  assert.equal(mergedAid.length, 2);
  assert.deepEqual(
    mergedAid.find((a) => a.id === 'FG-AID-CLOUD-2')?.assignedVolunteers,
    ['Alex']
  );
});

test('60-second Live Storm Demo state machine advances through all 4 steps cleanly', () => {
  let state = { ...createInitialDemoState(), active: true };
  assert.equal(isDemoComplete(state), false);
  assert.equal(getNextPendingDemoStep(state)?.id, 'intake');
  assert.equal(formatDemoTimer(0), '00:00');
  assert.equal(formatDemoTimer(65), '01:05');

  for (const step of LIVE_STORM_DEMO_STEPS) {
    assert.equal(getNextPendingDemoStep(state)?.id, step.id);
    state = markDemoStepCompleted(
      state,
      step.id,
      `Done ${step.id}`,
      step.id === 'intake' ? 'FG-INC-DEMO-1' : undefined
    );
  }

  assert.equal(isDemoComplete(state), true);
  assert.equal(getNextPendingDemoStep(state), null);
  assert.equal(state.createdIncidentId, 'FG-INC-DEMO-1');
  assert.equal(state.completedStepIds.length, 4);
});
