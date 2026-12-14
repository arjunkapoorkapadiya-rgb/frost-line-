import {
  AssistanceRequest,
  IncidentCategory,
  IncidentRecord,
  IncidentSeverity,
  IncidentStatus,
} from './frostguardLogic';

export interface CloudIncidentDoc {
  id: string;
  title: string;
  category: string;
  severity: 'low' | 'moderate' | 'high' | 'critical';
  status: 'submitted' | 'under_review' | 'verified' | 'assigned' | 'in_progress' | 'resolved';
  locationName: string;
  lat: number;
  lng: number;
  description: string;
  reporterId: string;
  reporterName?: string;
  verified?: boolean;
  assignedTeam?: string;
  createdAt: string;
}

export interface CloudAssistanceDoc {
  id: string;
  residentName: string;
  category: string;
  urgency: 'routine' | 'priority' | 'urgent';
  status: 'open' | 'matched' | 'in_progress' | 'completed';
  locationName: string;
  notes: string;
  requesterUid: string;
  assignedVolunteerUid?: string;
  assignedVolunteerName?: string;
  createdAt: string;
}

const SEVERITY_TO_CLOUD: Record<IncidentSeverity, CloudIncidentDoc['severity']> = {
  Low: 'low',
  Moderate: 'moderate',
  High: 'high',
  Critical: 'critical',
};

const SEVERITY_FROM_CLOUD: Record<CloudIncidentDoc['severity'], IncidentSeverity> = {
  low: 'Low',
  moderate: 'Moderate',
  high: 'High',
  critical: 'Critical',
};

const STATUS_TO_CLOUD: Record<IncidentStatus, CloudIncidentDoc['status']> = {
  Submitted: 'submitted',
  'Under review': 'under_review',
  Verified: 'verified',
  Assigned: 'assigned',
  'In progress': 'in_progress',
  Resolved: 'resolved',
};

const STATUS_FROM_CLOUD: Record<CloudIncidentDoc['status'], IncidentStatus> = {
  submitted: 'Submitted',
  under_review: 'Under review',
  verified: 'Verified',
  assigned: 'Assigned',
  in_progress: 'In progress',
  resolved: 'Resolved',
};

const VALID_CATEGORIES: Set<IncidentCategory> = new Set([
  'Snow-covered or blocked roads',
  'Dangerous icy surfaces',
  'Power outages',
  'Heating failures',
  'Damaged infrastructure',
  'Flooding caused by winter conditions',
  'People requiring assistance',
  'Other winter-related hazards',
]);

const VALID_ASSISTANCE_CATEGORIES: Set<AssistanceRequest['category']> = new Set([
  'Checking on isolated neighbors',
  'Delivering essential supplies',
  'Providing transportation information',
  'Helping locate accessible community resources',
  'Requesting assistance with basic winter preparedness',
]);

export function mapIncidentToCloudPayload(
  incident: IncidentRecord,
  reporterUid: string,
  fallbackReporterName?: string
): CloudIncidentDoc {
  const payload: CloudIncidentDoc = {
    id: incident.id.slice(0, 40),
    title: incident.title.slice(0, 140),
    category: incident.category.slice(0, 60),
    severity: SEVERITY_TO_CLOUD[incident.severity] || 'moderate',
    status: STATUS_TO_CLOUD[incident.status] || 'submitted',
    locationName: incident.locationName.slice(0, 140),
    lat: Number.isFinite(incident.lat) ? Number(incident.lat) : 44.9778,
    lng: Number.isFinite(incident.lng) ? Number(incident.lng) : -93.265,
    description: (incident.description || incident.title).slice(0, 1200),
    reporterId: reporterUid.slice(0, 80),
    reporterName: (incident.reportedBy || fallbackReporterName || 'Field Reporter').slice(0, 80),
    verified: Boolean(incident.verified),
    createdAt: (incident.createdAtIso || new Date().toISOString()).slice(0, 40),
  };

  if (incident.assignedTeam && incident.assignedTeam.trim().length > 0) {
    payload.assignedTeam = incident.assignedTeam.trim().slice(0, 80);
  }
  return payload;
}

export function cloudIncidentToRecord(docData: CloudIncidentDoc): IncidentRecord {
  const status = STATUS_FROM_CLOUD[docData.status] || 'Submitted';
  const severity = SEVERITY_FROM_CLOUD[docData.severity] || 'Moderate';
  const category: IncidentCategory = VALID_CATEGORIES.has(docData.category as IncidentCategory)
    ? (docData.category as IncidentCategory)
    : 'Other winter-related hazards';
  const verified =
    typeof docData.verified === 'boolean'
      ? docData.verified
      : status === 'Verified' ||
        status === 'Assigned' ||
        status === 'In progress' ||
        status === 'Resolved';

  return {
    id: docData.id,
    title: docData.title,
    category,
    severity,
    status,
    verified,
    locationName: docData.locationName,
    lat: Number(docData.lat),
    lng: Number(docData.lng),
    description: docData.description,
    reportedBy: docData.reporterName || 'Cloud Synced Reporter',
    reporterId: docData.reporterId,
    assignedTeam: docData.assignedTeam || null,
    reportedAt: docData.createdAt,
    createdAtIso: docData.createdAt,
    corroboratedByCount: 1,
    dataOrigin: verified ? 'Responder-Verified' : 'User-Submitted',
    provenance: verified ? 'VERIFIED' : 'USER_REPORTED',
    updates: [
      {
        id: `CLOUD-${docData.id}`,
        incidentId: docData.id,
        timestamp: docData.createdAt,
        actorName: docData.reporterName || 'Cloud Persistence Sync',
        actorRole: verified ? 'Responder' : 'Citizen',
        newStatus: status,
        note: 'Restored from persistent Firestore cloud database.',
      },
    ],
  };
}

/**
 * Merges Firestore-persisted incidents with live Express server incidents.
 * Preserves server records (with rich live notes/corroborations) while restoring
 * any cloud-persisted incidents that were lost across container restarts,
 * and preferring more-advanced workflow states from either side.
 */
const STATUS_RANK: Record<IncidentStatus, number> = {
  Submitted: 1,
  'Under review': 2,
  Verified: 3,
  Assigned: 4,
  'In progress': 5,
  Resolved: 6,
};

export function mergeCloudAndServerIncidents(
  serverIncidents: IncidentRecord[],
  cloudDocs: CloudIncidentDoc[]
): IncidentRecord[] {
  const byId = new Map<string, IncidentRecord>();
  for (const inc of serverIncidents) {
    byId.set(inc.id, inc);
  }

  for (const docData of cloudDocs) {
    if (!docData || !docData.id) continue;
    const mapped = cloudIncidentToRecord(docData);
    const existing = byId.get(mapped.id);
    if (!existing) {
      byId.set(mapped.id, mapped);
    } else if (STATUS_RANK[mapped.status] > STATUS_RANK[existing.status]) {
      byId.set(mapped.id, {
        ...existing,
        status: mapped.status,
        verified: mapped.verified || existing.verified,
        assignedTeam: mapped.assignedTeam || existing.assignedTeam,
      });
    }
  }

  return Array.from(byId.values()).sort((a, b) =>
    String(b.createdAtIso || b.reportedAt).localeCompare(String(a.createdAtIso || a.reportedAt))
  );
}

export function mapAssistanceToCloudPayload(
  req: AssistanceRequest,
  requesterUid: string
): CloudAssistanceDoc {
  const urgencyMap: Record<AssistanceRequest['urgency'], CloudAssistanceDoc['urgency']> = {
    Standard: 'routine',
    Elevated: 'priority',
    Urgent: 'urgent',
  };
  const statusMap: Record<AssistanceRequest['status'], CloudAssistanceDoc['status']> = {
    Open: 'open',
    'Volunteer Interested': 'matched',
    'Verified & Active': 'in_progress',
    Completed: 'completed',
  };

  const payload: CloudAssistanceDoc = {
    id: req.id.slice(0, 40),
    residentName: req.requesterDisplayName.slice(0, 80),
    category: req.category.slice(0, 60),
    urgency: urgencyMap[req.urgency] || 'priority',
    status: statusMap[req.status] || 'open',
    locationName: req.approximateLocation.slice(0, 140),
    notes: `${req.title}: ${req.description}`.slice(0, 800),
    requesterUid: requesterUid.slice(0, 80),
    createdAt: (req.createdAt || new Date().toISOString()).slice(0, 40),
  };

  if (req.assignedVolunteers && req.assignedVolunteers.length > 0) {
    payload.assignedVolunteerName = req.assignedVolunteers[0].slice(0, 80);
  }
  return payload;
}

export function mergeCloudAndServerAssistance(
  serverItems: AssistanceRequest[],
  cloudDocs: CloudAssistanceDoc[]
): AssistanceRequest[] {
  const byId = new Map<string, AssistanceRequest>();
  for (const item of serverItems) {
    byId.set(item.id, item);
  }

  const urgencyFromCloud: Record<CloudAssistanceDoc['urgency'], AssistanceRequest['urgency']> = {
    routine: 'Standard',
    priority: 'Elevated',
    urgent: 'Urgent',
  };
  const statusFromCloud: Record<CloudAssistanceDoc['status'], AssistanceRequest['status']> = {
    open: 'Open',
    matched: 'Volunteer Interested',
    in_progress: 'Verified & Active',
    completed: 'Completed',
  };

  for (const docData of cloudDocs) {
    if (!docData || !docData.id || byId.has(docData.id)) continue;
    const category: AssistanceRequest['category'] = VALID_ASSISTANCE_CATEGORIES.has(
      docData.category as AssistanceRequest['category']
    )
      ? (docData.category as AssistanceRequest['category'])
      : 'Checking on isolated neighbors';
    const [rawTitle, ...rest] = (docData.notes || '').split(': ');
    byId.set(docData.id, {
      id: docData.id,
      category,
      title: (rawTitle || docData.category).slice(0, 100),
      description: (rest.join(': ') || docData.notes || 'Cloud-synced mutual aid request.').slice(
        0,
        600
      ),
      requesterDisplayName: docData.residentName,
      requesterId: docData.requesterUid,
      approximateLocation: docData.locationName,
      lat: 44.9778,
      lng: -93.265,
      urgency: urgencyFromCloud[docData.urgency] || 'Elevated',
      status: statusFromCloud[docData.status] || 'Open',
      assignedVolunteers: docData.assignedVolunteerName ? [docData.assignedVolunteerName] : [],
      moderationVerified: docData.status !== 'open',
      createdAt: docData.createdAt,
      safetyNotice: 'Meet in public or verify identity before sharing exact residence details.',
      dataOrigin: 'User-Submitted',
      provenance: 'USER_REPORTED',
    });
  }

  return Array.from(byId.values()).sort((a, b) =>
    String(b.createdAt).localeCompare(String(a.createdAt))
  );
}
