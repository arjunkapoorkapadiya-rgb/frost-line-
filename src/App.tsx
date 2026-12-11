import React, { useCallback, useEffect, useState } from 'react';
import readyWinterPlowHero from './assets/images/ready_winter_plow_hero_1796917366003.jpg';
import {
  AppNotification,
  AssistanceRequest,
  AuditLogEntry,
  EmergencyResource,
  Ics213ResourceRequest,
  IncidentRecord,
  IncidentSeverity,
  IncidentStatus,
  IncidentSubmissionInput,
  MedicalLifelineRecord,
  MunicipalInventorySnapshot,
  NwsLiveAlert,
  PlowCorridor,
  SubstationFeederPolygon,
  UserProfile,
  UserRole,
  WeatherSnapshot,
} from './utils/frostguardLogic';
import {
  DEMO_USERS,
  INITIAL_ASSISTANCE_REQUESTS,
  INITIAL_AUDIT_LOGS,
  INITIAL_EMERGENCY_RESOURCES,
  INITIAL_FG_INCIDENTS,
  INITIAL_ICS213_REQUESTS,
  INITIAL_MEDICAL_LIFELINES,
  INITIAL_MUNICIPAL_INVENTORY,
  INITIAL_NOTIFICATIONS,
  INITIAL_PLOW_CORRIDORS,
  INITIAL_SUBSTATION_POLYGONS,
} from './data/frostguardSeed';
import { LandingPage } from './components/LandingPage';
import { CommandCenterView } from './components/CommandCenterView';
import { IncidentReportPanel } from './components/IncidentReportPanel';
import { FrostAiAndPlannerView } from './components/FrostAiAndPlannerView';
import { CommunityAndResourcesView } from './components/CommunityAndResourcesView';
import { PlowAndGridOperationsView } from './components/PlowAndGridOperationsView';
import { WinterCalculatorsAndAuditView } from './components/WinterCalculatorsAndAuditView';
import {
  auth,
  onAuthStateChanged,
  signInWithGooglePopup,
  signOutFirebase,
  syncIncidentToFirestore,
  testFirestoreConnection,
  User as FirebaseUser,
} from './lib/firebase';

export type AppView =
  | 'landing'
  | 'command'
  | 'incidents'
  | 'plowgrid'
  | 'lifelines'
  | 'report'
  | 'frostai'
  | 'planner'
  | 'community'
  | 'resources'
  | 'alerts'
  | 'calculators'
  | 'audit';

const WORKSPACE_PAGES: { id: AppView; code: string; label: string }[] = [
  { id: 'command', code: '01', label: 'Frostline Command Map' },
  { id: 'incidents', code: '02', label: 'Frostline Incident Triage' },
  { id: 'plowgrid', code: '03', label: 'Frostline 511 Plow & Parking' },
  { id: 'lifelines', code: '04', label: 'Frostline Medical Lifelines' },
  { id: 'report', code: '05', label: 'Frostline Report Hazard' },
  { id: 'frostai', code: '06', label: 'FrostAI & 72h Planner' },
  { id: 'community', code: '07', label: 'Mutual Aid & Shelters' },
  { id: 'calculators', code: '08', label: 'Winter Safety Calculators' },
  { id: 'audit', code: '09', label: '100-Item Engineering Audit' },
];

const SIDEBAR_HAZARD_ITEMS: { label: string; targetView: AppView; anchor?: string; isWinter?: boolean }[] = [
  { label: 'All Hazards', targetView: 'landing', anchor: '#prepare' },
  { label: 'Emergency Alerts', targetView: 'alerts' },
  { label: 'Avalanche', targetView: 'landing', anchor: '#prepare' },
  { label: 'Biohazard Exposure', targetView: 'landing', anchor: '#prepare' },
  { label: 'Cybersecurity', targetView: 'landing', anchor: '#prepare' },
  { label: 'Drought', targetView: 'landing', anchor: '#prepare' },
  { label: 'Earthquakes', targetView: 'landing', anchor: '#prepare' },
  { label: 'Explosions', targetView: 'landing', anchor: '#prepare' },
  { label: 'Extreme Heat', targetView: 'landing', anchor: '#prepare' },
  { label: 'Floods', targetView: 'landing', anchor: '#prepare' },
  { label: 'Chemicals and Hazardous Materials Incidents', targetView: 'landing', anchor: '#prepare' },
  { label: 'Home Fires', targetView: 'landing', anchor: '#safe' },
  { label: 'Home Safety', targetView: 'landing', anchor: '#safe' },
  { label: 'Household Chemical Emergencies', targetView: 'landing', anchor: '#safe' },
  { label: 'Hurricanes', targetView: 'landing', anchor: '#prepare' },
  { label: 'Landslides & Debris Flow', targetView: 'landing', anchor: '#prepare' },
  { label: 'Mass Gathering Incidents', targetView: 'incidents' },
  { label: 'Pandemic', targetView: 'landing', anchor: '#prepare' },
  { label: 'Power Outages', targetView: 'lifelines' },
  { label: 'Radiation Emergencies', targetView: 'landing', anchor: '#prepare' },
  { label: 'Severe Weather', targetView: 'command' },
  { label: 'Space Weather', targetView: 'landing', anchor: '#prepare' },
  { label: 'Thunderstorms & Lightning', targetView: 'landing', anchor: '#prepare' },
  { label: 'Tornadoes', targetView: 'landing', anchor: '#prepare' },
  { label: 'Tsunamis', targetView: 'landing', anchor: '#prepare' },
  { label: 'Volcanoes', targetView: 'landing', anchor: '#prepare' },
  { label: 'Wildfires', targetView: 'landing', anchor: '#prepare' },
  { label: 'Winter Weather', targetView: 'landing', isWinter: true },
  { label: 'Recovering from Disaster', targetView: 'community' },
];

const OFFLINE_QUEUE_STORAGE_KEY = 'frostguard_offline_queue_v1';

export default function App() {
  const [activeView, setActiveView] = useState<AppView>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('autostart') === '1' ? 'command' : 'landing';
  });

  const [showGovBannerDetails, setShowGovBannerDetails] = useState<boolean>(false);
  const [headerSearchQuery, setHeaderSearchQuery] = useState<string>('');

  // In-memory server-verified authentication state (never stored in localStorage)
  const [currentUser, setCurrentUser] = useState<UserProfile>(DEMO_USERS.Citizen);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [showRoleModal, setShowRoleModal] = useState<boolean>(false);

  // Firebase Auth & Firestore Connection State + Google Maps Tier 2 Quota Defense
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [firestoreConnected, setFirestoreConnected] = useState<boolean>(false);
  const [quotaExceeded, setQuotaExceeded] = useState<boolean>(false);

  // Command Palette (Cmd+K / Ctrl+K)
  const [showCommandPalette, setShowCommandPalette] = useState<boolean>(false);
  const [commandSearch, setCommandSearch] = useState<string>('');

  // Connected Platform Entities
  const [incidents, setIncidents] = useState<IncidentRecord[]>(INITIAL_FG_INCIDENTS);
  const [assistanceRequests, setAssistanceRequests] = useState<AssistanceRequest[]>(
    INITIAL_ASSISTANCE_REQUESTS
  );
  const [resources, setResources] = useState<EmergencyResource[]>(INITIAL_EMERGENCY_RESOURCES);
  const [notifications, setNotifications] = useState<AppNotification[]>(INITIAL_NOTIFICATIONS);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(INITIAL_AUDIT_LOGS);
  const [plowCorridors, setPlowCorridors] = useState<PlowCorridor[]>(INITIAL_PLOW_CORRIDORS);
  const [medicalLifelines, setMedicalLifelines] = useState<MedicalLifelineRecord[]>(
    INITIAL_MEDICAL_LIFELINES
  );
  const [substationPolygons, setSubstationPolygons] = useState<SubstationFeederPolygon[]>(
    INITIAL_SUBSTATION_POLYGONS
  );
  const [ics213Requests, setIcs213Requests] = useState<Ics213ResourceRequest[]>(
    INITIAL_ICS213_REQUESTS
  );
  const [municipalInventory, setMunicipalInventory] = useState<MunicipalInventorySnapshot>(
    INITIAL_MUNICIPAL_INVENTORY
  );
  const [, setSseConnected] = useState<boolean>(false);

  const [nwsAlerts, setNwsAlerts] = useState<NwsLiveAlert[]>([]);
  const [nwsSourceLabel, setNwsSourceLabel] = useState<string>(
    'Live Frostline Weather Alert Feed'
  );

  // Weather & Durable Offline Resilience Queue (localStorage backed)
  const [weather, setWeather] = useState<WeatherSnapshot | null>(null);
  const [weatherLoading, setWeatherLoading] = useState<boolean>(false);
  const [isOfflineMode, setIsOfflineMode] = useState<boolean>(false);
  const [offlineQueue, setOfflineQueue] = useState<IncidentSubmissionInput[]>(() => {
    try {
      const cached = localStorage.getItem(OFFLINE_QUEUE_STORAGE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore storage read errors
    }
    return [];
  });
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(OFFLINE_QUEUE_STORAGE_KEY, JSON.stringify(offlineQueue));
    } catch {
      // Ignore storage quota errors
    }
  }, [offlineQueue]);

  // Global keyboard shortcut Cmd+K / Ctrl+K for Command Palette
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowCommandPalette((prev) => !prev);
      } else if (e.key === 'Escape') {
        setShowCommandPalette(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const authenticateDemoRole = useCallback(async (role: UserRole) => {
    try {
      const res = await fetch('/api/auth/demo-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role }),
      });
      if (res.ok) {
        const data = await res.json();
        setAuthToken(data.token);
        setCurrentUser(data.user);
        return data.token as string;
      }
    } catch {
      // Fallback to local profile if offline
    }
    setCurrentUser(DEMO_USERS[role]);
    return null;
  }, []);

  const fetchWeather = useCallback(
    async (lat = 44.9778, lng = -93.265, label = 'Minneapolis Metro Sector') => {
      setWeatherLoading(true);
      try {
        const [weatherRes, nwsRes] = await Promise.all([
          fetch(
            `/api/weather?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(
              lng
            )}&label=${encodeURIComponent(label)}`
          ),
          fetch(`/api/nws-alerts?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`),
        ]);
        if (weatherRes.ok) {
          const snapshot = (await weatherRes.json()) as WeatherSnapshot;
          setWeather(snapshot);
        }
        if (nwsRes.ok) {
          const nwsData = await nwsRes.json();
          if (Array.isArray(nwsData.alerts)) {
            setNwsAlerts(nwsData.alerts);
          }
          if (nwsData.source) {
            setNwsSourceLabel(nwsData.source);
          }
        }
      } catch {
        // Keep existing weather state on transient network failure
      } finally {
        setWeatherLoading(false);
      }
    },
    []
  );

  const hydrateFromServerState = useCallback((data: Record<string, unknown>) => {
    if (Array.isArray(data.incidents)) setIncidents(data.incidents as IncidentRecord[]);
    if (Array.isArray(data.assistanceRequests))
      setAssistanceRequests(data.assistanceRequests as AssistanceRequest[]);
    if (Array.isArray(data.resources)) setResources(data.resources as EmergencyResource[]);
    if (Array.isArray(data.notifications))
      setNotifications(data.notifications as AppNotification[]);
    if (Array.isArray(data.auditLogs)) setAuditLogs(data.auditLogs as AuditLogEntry[]);
    if (Array.isArray(data.plowCorridors))
      setPlowCorridors(data.plowCorridors as PlowCorridor[]);
    if (Array.isArray(data.medicalLifelines))
      setMedicalLifelines(data.medicalLifelines as MedicalLifelineRecord[]);
    if (Array.isArray(data.substationPolygons))
      setSubstationPolygons(data.substationPolygons as SubstationFeederPolygon[]);
    if (Array.isArray(data.ics213Requests))
      setIcs213Requests(data.ics213Requests as Ics213ResourceRequest[]);
    if (data.municipalInventory && typeof data.municipalInventory === 'object') {
      setMunicipalInventory(data.municipalInventory as MunicipalInventorySnapshot);
    }
  }, []);

  const fetchInitialState = useCallback(async () => {
    try {
      const res = await fetch('/api/state');
      if (res.ok) {
        const data = await res.json();
        hydrateFromServerState(data);
      }
    } catch {
      // Seed state is already populated
    }
  }, [hydrateFromServerState]);

  useEffect(() => {
    authenticateDemoRole('Citizen');
    fetchInitialState();
    fetchWeather();
    testFirestoreConnection().then((ok) => setFirestoreConnected(ok));
  }, [authenticateDemoRole, fetchInitialState, fetchWeather]);

  // Tier 2 Google Maps Demo Key Quota Exceeded Listener + Firebase Auth Listener
  useEffect(() => {
    const onQuotaExceeded = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    const unsubAuth = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
    });
    return () => {
      window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
      unsubAuth();
    };
  }, []);

  // Real-time Server-Sent Events (/api/stream) subscription
  useEffect(() => {
    if (typeof EventSource === 'undefined') return;
    const es = new EventSource('/api/stream');
    es.onopen = () => setSseConnected(true);
    es.onerror = () => setSseConnected(false);
    es.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data);
        if (payload && payload.state) {
          hydrateFromServerState(payload.state);
        }
      } catch {
        // Ignore malformed SSE event
      }
    };
    return () => {
      es.close();
    };
  }, [hydrateFromServerState]);

  const handleSwitchRole = async (role: UserRole) => {
    await authenticateDemoRole(role);
    setStatusFeedback(
      `Switched active Frostline session to ${role} (${DEMO_USERS[role].name} — ${DEMO_USERS[role].badgeOrOrg}).`
    );
    setShowRoleModal(false);
  };

  const handleHeaderSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = headerSearchQuery.trim().toLowerCase();
    if (!q) return;
    if (q.includes('plow') || q.includes('511') || q.includes('parking')) {
      setActiveView('plowgrid');
    } else if (q.includes('calc') || q.includes('chill') || q.includes('roof') || q.includes('salt') || q.includes('deicer')) {
      setActiveView('calculators');
    } else if (q.includes('audit') || q.includes('100')) {
      setActiveView('audit');
    } else if (q.includes('lifeline') || q.includes('generator') || q.includes('power') || q.includes('pipe')) {
      setActiveView('lifelines');
    } else if (q.includes('report') || q.includes('hazard')) {
      setActiveView('report');
    } else if (q.includes('plan') || q.includes('72') || q.includes('kit') || q.includes('ai')) {
      setActiveView('frostai');
    } else if (q.includes('shelter') || q.includes('aid') || q.includes('volunteer')) {
      setActiveView('community');
    } else if (q.includes('triage') || q.includes('incident')) {
      setActiveView('incidents');
    } else if (q.includes('map') || q.includes('command')) {
      setActiveView('command');
    } else {
      setShowCommandPalette(true);
      setCommandSearch(headerSearchQuery);
    }
  };

  const handleSubmitIncident = async (
    input: IncidentSubmissionInput
  ): Promise<IncidentRecord | null> => {
    if (isOfflineMode) {
      setOfflineQueue((prev) => [...prev, input]);
      setStatusFeedback(
        `Queued "${input.title}" in durable localStorage queue (Pending Synchronization when connection restores).`
      );
      return null;
    }

    let token = authToken;
    if (!token) {
      token = await authenticateDemoRole(currentUser.role);
    }

    const res = await fetch('/api/incidents', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(input),
    });

    const data = await res.json();
    if (!res.ok) {
      setStatusFeedback(data.error || 'Unable to submit incident report.');
      return null;
    }

    const createdInc = data.incident as IncidentRecord;
    syncIncidentToFirestore({
      id: createdInc.id,
      title: createdInc.title,
      category: createdInc.category,
      severity: createdInc.severity.toLowerCase() as 'low' | 'moderate' | 'high' | 'critical',
      status: 'submitted',
      locationName: createdInc.locationName,
      lat: createdInc.lat,
      lng: createdInc.lng,
      description: createdInc.description,
      reporterName: currentUser.name,
      createdAt: new Date().toISOString(),
    }).catch(() => {});

    setIncidents((prev) => [createdInc, ...prev]);
    if (data.notifications) setNotifications(data.notifications);
    if (data.auditLogs) setAuditLogs(data.auditLogs);
    setStatusFeedback(
      `Incident ${createdInc.id} submitted and added to the Responder verification queue.`
    );
    return createdInc;
  };

  const handleSyncOfflineQueue = async () => {
    if (offlineQueue.length === 0) return;
    setIsOfflineMode(false);
    const itemsToSync = [...offlineQueue];
    setOfflineQueue([]);

    let syncedCount = 0;
    for (const item of itemsToSync) {
      const created = await handleSubmitIncident(item);
      if (created) syncedCount++;
    }
    setStatusFeedback(
      `Synchronized ${syncedCount} locally queued winter incident report(s) with Frostline Command Center.`
    );
  };

  const handleCorroborateIncident = async (incidentId: string) => {
    let token = authToken;
    if (!token) {
      token = await authenticateDemoRole(currentUser.role);
    }

    const res = await fetch(`/api/incidents/${encodeURIComponent(incidentId)}/corroborate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });

    const data = await res.json();
    if (!res.ok) {
      setStatusFeedback(data.error || 'Unable to corroborate incident.');
      return;
    }

    setIncidents((prev) => prev.map((i) => (i.id === incidentId ? data.incident : i)));
    if (data.auditLogs) setAuditLogs(data.auditLogs);
    setStatusFeedback(
      `Logged field witness corroboration for ${incidentId} (Total confirmations: ${data.incident.corroboratedByCount}).`
    );
  };

  const handleManageIncident = async (
    incidentId: string,
    payload: {
      status?: IncidentStatus;
      severity?: IncidentSeverity;
      verified?: boolean;
      assignedTeam?: string | null;
      note?: string;
    }
  ) => {
    let token = authToken;
    if (!token) {
      token = await authenticateDemoRole(currentUser.role);
    }

    const res = await fetch(`/api/incidents/${encodeURIComponent(incidentId)}/manage`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(payload),
    });

    const data = await res.json();
    if (!res.ok) {
      setStatusFeedback(data.error || 'Action not permitted for current role.');
      return;
    }

    setIncidents((prev) => prev.map((i) => (i.id === incidentId ? data.incident : i)));
    if (data.notifications) setNotifications(data.notifications);
    if (data.auditLogs) setAuditLogs(data.auditLogs);
    setStatusFeedback(
      `Updated ${incidentId}: Status "${data.incident.status}" (${
        data.incident.verified ? 'Responder-Verified' : 'Unverified'
      }).`
    );
  };

  const handleDispatchPlowSweep = async (corridorId: string) => {
    let token = authToken;
    if (!token) {
      token = await authenticateDemoRole(currentUser.role);
    }

    const res = await fetch(`/api/plow-corridors/${encodeURIComponent(corridorId)}/sweep`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });

    const data = await res.json();
    if (!res.ok) {
      setStatusFeedback(data.error || 'Unable to dispatch 511 snowplow sweep.');
      return;
    }

    if (data.plowCorridors) setPlowCorridors(data.plowCorridors);
    if (data.municipalInventory) setMunicipalInventory(data.municipalInventory);
    if (data.notifications) setNotifications(data.notifications);
    if (data.auditLogs) setAuditLogs(data.auditLogs);
    setStatusFeedback(
      `Dispatched 511 Plow & Brine Sweep on ${data.corridor.routeName}; Passability Index restored to ${data.corridor.passabilityIndex}/100.`
    );
  };

  const handleCreateIcs213Request = async (payload: {
    resourceType: Ics213ResourceRequest['resourceType'];
    quantityRequested: number;
    requestingSector: string;
    destinationFacility: string;
    priority: Ics213ResourceRequest['priority'];
  }) => {
    let token = authToken;
    if (!token) {
      token = await authenticateDemoRole(currentUser.role);
    }

    const res = await fetch('/api/ics213', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        resourceType: payload.resourceType,
        quantity: `${payload.quantityRequested} unit(s)`,
        destinationSector: `${payload.requestingSector} — ${payload.destinationFacility}`,
        priority: payload.priority,
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      setStatusFeedback(data.error || 'Unable to file depot resource request.');
      return;
    }

    if (data.ics213Requests) setIcs213Requests(data.ics213Requests);
    if (data.notifications) setNotifications(data.notifications);
    if (data.auditLogs) setAuditLogs(data.auditLogs);
    setStatusFeedback(
      `Filed Frostline Depot Resource Request ${data.request.id}: ${data.request.quantity} ${data.request.resourceType}.`
    );
  };

  const handleAdvanceIcs213Request = async (requestId: string) => {
    let token = authToken;
    if (!token) {
      token = await authenticateDemoRole(currentUser.role);
    }

    const res = await fetch(`/api/ics213/${encodeURIComponent(requestId)}/advance`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });

    const data = await res.json();
    if (!res.ok) {
      setStatusFeedback(
        data.error || 'Responder/Admin authorization required for depot resource dispatch.'
      );
      return;
    }

    if (data.ics213Requests) setIcs213Requests(data.ics213Requests);
    if (data.municipalInventory) setMunicipalInventory(data.municipalInventory);
    if (data.auditLogs) setAuditLogs(data.auditLogs);
    setStatusFeedback(`Advanced Frostline Depot Request ${requestId} to "${data.request.status}".`);
  };

  const handleRegisterMedicalLifeline = async (payload: {
    approximateBlock: string;
    substationFeeder: string;
    medicalDevice: MedicalLifelineRecord['medicalDevice'];
    batteryHoursRemaining: number;
    substationEtrHours: number;
    indoorTempF: number;
  }) => {
    let token = authToken;
    if (!token) {
      token = await authenticateDemoRole(currentUser.role);
    }

    const res = await fetch('/api/medical-lifelines', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(payload),
    });

    const data = await res.json();
    if (!res.ok) {
      setStatusFeedback(data.error || 'Unable to register medical lifeline.');
      return;
    }

    if (data.medicalLifelines) setMedicalLifelines(data.medicalLifelines);
    if (data.notifications) setNotifications(data.notifications);
    if (data.auditLogs) setAuditLogs(data.auditLogs);
    setStatusFeedback(
      `Logged privacy-masked Medical Power Lifeline ${data.lifeline.id} (${data.lifeline.urgencyTier}).`
    );
  };

  const handleInterveneMedicalLifeline = async (
    lifelineId: string,
    interventionStatus: 'Mobile Battery Unit Dispatched' | 'Transferred to Microgrid Hub'
  ) => {
    let token = authToken;
    if (!token) {
      token = await authenticateDemoRole(currentUser.role);
    }

    const res = await fetch(
      `/api/medical-lifelines/${encodeURIComponent(lifelineId)}/intervene`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ interventionStatus }),
      }
    );

    const data = await res.json();
    if (!res.ok) {
      setStatusFeedback(
        data.error || 'Responder authorization required for mobile power dispatch.'
      );
      return;
    }

    if (data.medicalLifelines) setMedicalLifelines(data.medicalLifelines);
    if (data.notifications) setNotifications(data.notifications);
    if (data.auditLogs) setAuditLogs(data.auditLogs);
    setStatusFeedback(
      `Updated ${lifelineId}: ${interventionStatus} (+12h battery reserve staged).`
    );
  };

  const handleCreateAssistanceRequest = async (payload: {
    category: AssistanceRequest['category'];
    title: string;
    description: string;
    approximateLocation: string;
    urgency: AssistanceRequest['urgency'];
  }) => {
    let token = authToken;
    if (!token) {
      token = await authenticateDemoRole(currentUser.role);
    }

    const res = await fetch('/api/assistance', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(payload),
    });

    const data = await res.json();
    if (res.ok) {
      setAssistanceRequests((prev) => [data.assistanceRequest, ...prev]);
      if (data.notifications) setNotifications(data.notifications);
      setStatusFeedback(
        `Published privacy-masked community assistance request ${data.assistanceRequest.id}.`
      );
    }
  };

  const handleRegisterVolunteer = async (requestId: string, markCompleted = false) => {
    let token = authToken;
    if (!token) {
      token = await authenticateDemoRole(currentUser.role);
    }

    const res = await fetch(`/api/assistance/${encodeURIComponent(requestId)}/volunteer`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ markCompleted }),
    });

    const data = await res.json();
    if (!res.ok) {
      setStatusFeedback(data.error || 'Volunteer action failed.');
      return;
    }

    setAssistanceRequests((prev) =>
      prev.map((a) => (a.id === requestId ? data.assistanceRequest : a))
    );
    if (data.notifications) setNotifications(data.notifications);
    setStatusFeedback(
      markCompleted
        ? `Marked community assistance request ${requestId} completed.`
        : `Registered ${currentUser.name} as volunteer for ${requestId}.`
    );
  };

  const handleMarkNotificationRead = (notifId: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === notifId ? { ...n, read: true } : n))
    );
  };

  const handleBroadcastAnnouncement = async (title: string, message: string) => {
    let token = authToken;
    if (!token) {
      token = await authenticateDemoRole(currentUser.role);
    }

    const res = await fetch('/api/admin/broadcast', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ title, message }),
    });

    const data = await res.json();
    if (res.ok) {
      if (data.notifications) setNotifications(data.notifications);
      if (data.auditLogs) setAuditLogs(data.auditLogs);
      setStatusFeedback(`Published administrative announcement: "${title}".`);
    } else {
      setStatusFeedback(data.error || 'Unable to publish announcement.');
    }
  };

  const unreadCount = notifications.filter((n) => !n.read).length;

  const isPageGroupActive = (pageId: AppView): boolean => {
    if (pageId === 'frostai') return activeView === 'frostai' || activeView === 'planner';
    if (pageId === 'community')
      return activeView === 'community' || activeView === 'resources' || activeView === 'alerts';
    return activeView === pageId;
  };

  const normalizedCmdQuery = commandSearch.trim().toLowerCase();
  const matchingCmdPages = WORKSPACE_PAGES.filter(
    (p) =>
      !normalizedCmdQuery ||
      p.label.toLowerCase().includes(normalizedCmdQuery) ||
      p.code.toLowerCase().includes(normalizedCmdQuery)
  );
  const matchingCmdIncidents = incidents
    .filter(
      (i) =>
        !normalizedCmdQuery ||
        i.id.toLowerCase().includes(normalizedCmdQuery) ||
        i.title.toLowerCase().includes(normalizedCmdQuery) ||
        i.locationName.toLowerCase().includes(normalizedCmdQuery)
    )
    .slice(0, 4);

  return (
    <div id="top" className="min-h-screen bg-white text-[#1b1b1b] flex flex-col overflow-x-hidden">
      {/* Skip to main content accessibility link */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-[#3d6317] focus:text-white focus:px-4 focus:py-2 focus:text-sm"
      >
        Skip to main content
      </a>

      {/* Tier 2 Google Maps Demo Key Quota Banner */}
      {quotaExceeded && (
        <div
          style={{
            position: 'sticky',
            top: 0,
            zIndex: 9999,
            backgroundColor: '#fef3c7',
            borderBottom: '1px solid #f59e0b',
            color: '#92400e',
            padding: '12px 16px',
            fontSize: '14px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span>
            The free Google Maps demo key has reached its shared quota limit. To restore full map
            functionality,{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: '#b45309', fontWeight: 600, textDecoration: 'underline' }}
            >
              create your own Google Maps API key
            </a>{' '}
            and set it as your <code>VITE_GOOGLE_MAPS_API_KEY</code> secret in AI Studio.
          </span>
          <button
            type="button"
            onClick={() => setQuotaExceeded(false)}
            style={{
              background: 'none',
              border: 'none',
              color: '#92400e',
              cursor: 'pointer',
              fontSize: '18px',
              padding: '0 4px',
            }}
          >
            &times;
          </button>
        </div>
      )}

      {/* 1. FROSTLINE WINTER TELEMETRY & QUICK-ACCESS TOP BAR (Non-Governmental Civic Header Bar) */}
      <section
        aria-label="Frostline Winter Telemetry Bar"
        className="bg-[#f0f0f0] border-b border-[#dcdcdc] text-[#1b1b1b] text-xs"
      >
        <div className="max-w-[1160px] mx-auto px-4 sm:px-6 py-1.5 flex items-center justify-between gap-4">
          <div className="flex items-center flex-wrap gap-2">
            <span className="inline-block w-2.5 h-2.5 rounded-full bg-[#3d6317] shrink-0" />
            <p className="text-[12px] text-[#1b1b1b] font-medium">
              Frostline Winter Weather &amp; Community Resilience Platform ·{' '}
              <span className="font-mono text-[#3d6317] font-bold">
                {weather
                  ? `${weather.temperatureF}°F (Wind Chill ${weather.apparentTemperatureF}°F)`
                  : '14°F (Wind Chill -5°F)'}
              </span>
            </p>
            <button
              type="button"
              onClick={() => setShowGovBannerDetails((prev) => !prev)}
              aria-expanded={showGovBannerDetails}
              className="text-[12px] text-[#3d6317] underline hover:text-[#243d0c] inline-flex items-center gap-1 cursor-pointer font-semibold"
            >
              <span>Live Telemetry &amp; 100-Item Audit Summary</span>
              <svg className="w-3 h-3" viewBox="0 0 20 20" fill="currentColor">
                <path
                  fillRule="evenodd"
                  d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
                  clipRule="evenodd"
                />
              </svg>
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setActiveView('audit')}
              className="border border-[#3d6317] bg-[#f2f5ee] hover:bg-[#3d6317] hover:text-white px-2.5 py-1 text-[12px] text-[#3d6317] font-bold transition-colors cursor-pointer"
            >
              100-Item Audit
            </button>
            <button
              type="button"
              onClick={() => setActiveView('community')}
              className="border border-[#a9aeb1] bg-white hover:bg-[#f8f9fa] px-2.5 py-1 text-[12px] text-[#3d6317] font-medium inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <svg
                className="w-3.5 h-3.5 text-[#3d6317]"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <circle cx="12" cy="12" r="10" />
                <path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
              </svg>
              <span>Español</span>
            </button>
          </div>
        </div>

        {showGovBannerDetails && (
          <div className="max-w-[1160px] mx-auto px-4 sm:px-6 py-4 border-t border-[#dcdcdc] grid grid-cols-1 md:grid-cols-2 gap-6 text-xs text-[#1b1b1b]">
            <div>
              <p className="font-bold mb-1">
                Real-Time Winter Weather Telemetry &amp; 9 Integrated Tools
              </p>
              <p className="text-[#3d4551]">
                Frostline integrates live winter telemetry, 3D 511 snowplow corridor simulation,
                medical battery lifelines, 6 deterministic winter physics calculators, and neighbor
                mutual aid in one unified civic workspace.
              </p>
            </div>
            <div>
              <p className="font-bold mb-1">
                Complete 100-Item Engineering &amp; UI/UX Audit Ledger
              </p>
              <p className="text-[#3d4551]">
                Open Tool <strong>08 (Winter Safety Calculators)</strong> or Tool{' '}
                <strong>09 (100-Item Engineering Audit)</strong> to inspect every engineering
                upgrade, physics calculator, and interface improvement across Frostline.
              </p>
            </div>
          </div>
        )}
      </section>

      {/* 2. WHITE HEADER WITH FROSTLINE CHECKMARK LOGO & SEARCH BAR */}
      <header className="bg-white">
        <div className="max-w-[1160px] mx-auto px-4 sm:px-6 py-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          {/* Left: Frostline Logo in Green with Double-Checkmark Emblem */}
          <a
            href="#home"
            onClick={(e) => {
              e.preventDefault();
              setActiveView('landing');
            }}
            aria-label="Frostline Home"
            className="inline-flex flex-col items-start select-none group shrink-0"
          >
            <div className="relative pr-12 pt-4">
              <svg
                viewBox="0 0 90 44"
                className="w-16 h-8 absolute -top-1 right-0"
                aria-hidden="true"
              >
                <path
                  d="M6 26 L24 38 L78 6"
                  fill="none"
                  stroke="#538200"
                  strokeWidth="6.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M24 27 L34 35 L84 12"
                  fill="none"
                  stroke="#3d6317"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span className="text-[2.3rem] font-extrabold tracking-tight text-[#538200] group-hover:text-[#3d6317] leading-none font-sans">
                Frostline
              </span>
            </div>
          </a>

          {/* Right: About Frostline | Contact Us + Search Bar */}
          <div className="flex flex-col sm:items-end gap-2">
            <ul className="flex items-center gap-2 text-[12px] text-[#5b616b]">
              <li>
                <button
                  type="button"
                  onClick={() => setActiveView('audit')}
                  className="hover:underline text-[#3d6317] font-bold cursor-pointer"
                >
                  100-Item Audit
                </button>
              </li>
              <li aria-hidden="true">|</li>
              <li>
                <button
                  type="button"
                  onClick={() => setActiveView('calculators')}
                  className="hover:underline text-[#5b616b] cursor-pointer"
                >
                  Winter Calculators
                </button>
              </li>
              <li aria-hidden="true">|</li>
              <li>
                <button
                  type="button"
                  onClick={() => setActiveView('report')}
                  className="hover:underline text-[#5b616b] cursor-pointer"
                >
                  Report Hazard
                </button>
              </li>
              <li aria-hidden="true">|</li>
              <li>
                <button
                  type="button"
                  onClick={() => setShowRoleModal(true)}
                  className="font-semibold text-[#3d6317] hover:underline cursor-pointer"
                >
                  Role: {currentUser.role}
                </button>
              </li>
            </ul>

            <form onSubmit={handleHeaderSearchSubmit} className="flex items-stretch">
              <label htmlFor="frostline-header-search" className="sr-only">
                Enter Search Term(s):
              </label>
              <input
                id="frostline-header-search"
                type="search"
                value={headerSearchQuery}
                onChange={(e) => setHeaderSearchQuery(e.target.value)}
                placeholder="Search tools, calculators, audit..."
                className="border border-[#5b616b] border-r-0 px-3 py-1.5 text-sm text-[#1b1b1b] placeholder-[#5b616b] w-56 sm:w-64 bg-white focus:outline-none"
              />
              <button
                type="submit"
                aria-label="Search"
                className="bg-[#3d6317] hover:bg-[#2d4a10] text-white px-3.5 flex items-center justify-center transition-colors cursor-pointer"
              >
                <svg className="w-4 h-4" viewBox="0 0 20 20" fill="currentColor">
                  <path
                    fillRule="evenodd"
                    d="M9 3.5a5.5 5.5 0 100 11 5.5 5.5 0 000-11zM2 9a7 7 0 1112.452 4.391l3.328 3.329a.75.75 0 11-1.06 1.06l-3.329-3.328A7 7 0 012 9z"
                    clipRule="evenodd"
                  />
                </svg>
              </button>
            </form>
          </div>
        </div>

        {/* 3. FULL-WIDTH OLIVE GREEN PRIMARY NAVIGATION BAR (#3d6317) */}
        <nav aria-label="Primary navigation" className="bg-[#3d6317] text-white">
          <div className="max-w-[1160px] mx-auto px-4 sm:px-6 flex items-center flex-wrap">
            <button
              type="button"
              onClick={() => setActiveView('landing')}
              className={`px-4 py-3.5 text-[14px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                activeView === 'landing' ? 'bg-[#2d4a10] font-bold' : 'hover:bg-[#2d4a10]'
              }`}
            >
              <span>Disasters and Emergencies</span>
              <svg className="w-3.5 h-3.5 opacity-85" viewBox="0 0 20 20" fill="currentColor">
                <path
                  fillRule="evenodd"
                  d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
                  clipRule="evenodd"
                />
              </svg>
            </button>

            <button
              type="button"
              onClick={() => setActiveView('frostai')}
              className={`px-4 py-3.5 text-[14px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                activeView === 'frostai' || activeView === 'planner'
                  ? 'bg-[#2d4a10] font-bold'
                  : 'hover:bg-[#2d4a10]'
              }`}
            >
              <span>Make a Plan</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveView('command')}
              className={`px-4 py-3.5 text-[14px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                activeView === 'command' || activeView === 'incidents'
                  ? 'bg-[#2d4a10] font-bold'
                  : 'hover:bg-[#2d4a10]'
              }`}
            >
              <span>Frostline Command</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveView('plowgrid')}
              className={`px-4 py-3.5 text-[14px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                activeView === 'plowgrid' || activeView === 'lifelines' || activeView === 'report'
                  ? 'bg-[#2d4a10] font-bold'
                  : 'hover:bg-[#2d4a10]'
              }`}
            >
              <span>511 Plow &amp; Lifelines</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveView('calculators')}
              className={`px-4 py-3.5 text-[14px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                activeView === 'calculators' ? 'bg-[#2d4a10] font-bold' : 'hover:bg-[#2d4a10]'
              }`}
            >
              <span>Winter Calculators</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveView('community')}
              className={`px-4 py-3.5 text-[14px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                activeView === 'community' ||
                activeView === 'resources' ||
                activeView === 'alerts'
                  ? 'bg-[#2d4a10] font-bold'
                  : 'hover:bg-[#2d4a10]'
              }`}
            >
              <span>Resources</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveView('audit')}
              className={`px-4 py-3.5 text-[14px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                activeView === 'audit' ? 'bg-[#2d4a10] font-bold' : 'hover:bg-[#2d4a10]'
              }`}
            >
              <span>100-Item Audit</span>
            </button>
          </div>
        </nav>
      </header>

      {/* 4. FULL-BLEED WINTER SNOWPLOW PHOTOGRAPH BANNER (Exact Ready.gov Hero Banner) */}
      <div className="w-full h-[220px] sm:h-[320px] lg:h-[365px] overflow-hidden bg-[#d9e1e2] border-b border-[#e5e3dc]">
        <img
          src={readyWinterPlowHero}
          alt="plow clears snow during a storm"
          className="w-full h-full object-cover object-center"
        />
      </div>

      {/* 5. TWO-COLUMN USWDS MAIN LAYOUT (Left Sidebar + Right Main Content Column) */}
      <main id="main-content" className="flex-1 w-full bg-white">
        <div className="max-w-[1160px] mx-auto grid grid-cols-1 lg:grid-cols-12">
          {/* LEFT SIDEBAR NAVIGATION (Exact Ready.gov Warm Off-White Sidebar) */}
          <aside
            aria-label="Disasters and Emergencies navigation"
            className="lg:col-span-3 bg-[#f9f9f7] border-r border-[#eceae2] px-4 sm:px-6 py-8"
          >
            <ul className="border-t border-[#e5e3dc] divide-y divide-[#e5e3dc] text-[14px]">
              {/* Top Active Parent Category with Green Left Bar */}
              <li>
                <button
                  type="button"
                  onClick={() => setActiveView('landing')}
                  className="w-full text-left border-l-4 border-[#3d6317] pl-3 py-2.5 font-bold text-[#3d6317] hover:bg-[#f1f0ea] transition-colors cursor-pointer"
                >
                  Disasters and Emergencies
                </button>

                {/* Indented Hazard Sub-Items */}
                <ul className="border-t border-[#e5e3dc] divide-y divide-[#e5e3dc]">
                  {SIDEBAR_HAZARD_ITEMS.map((item) => {
                    const isCurrentWinter =
                      item.isWinter && activeView === 'landing';
                    return (
                      <li key={item.label}>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveView(item.targetView);
                            if (item.anchor && item.targetView === 'landing') {
                              setTimeout(() => {
                                const el = document.querySelector(item.anchor!);
                                if (el) el.scrollIntoView({ behavior: 'smooth' });
                              }, 50);
                            }
                          }}
                          className={`w-full text-left pl-6 pr-2 py-2 transition-colors cursor-pointer ${
                            isCurrentWinter
                              ? 'font-bold text-[#3d6317] bg-[#f2f5ee]'
                              : 'text-[#3d4551] hover:text-[#3d6317] hover:bg-[#f1f0ea]'
                          }`}
                        >
                          {item.label}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </li>

              {/* Frostline Operational Tool Links integrated directly into the Ready.gov Sidebar */}
              {WORKSPACE_PAGES.map((tool) => {
                const isActive = isPageGroupActive(tool.id);
                return (
                  <li key={tool.id}>
                    <button
                      type="button"
                      onClick={() => setActiveView(tool.id)}
                      className={`w-full text-left px-3 py-2.5 transition-colors cursor-pointer ${
                        isActive
                          ? 'border-l-4 border-[#3d6317] font-bold text-[#3d6317] bg-[#f2f5ee]'
                          : 'text-[#3d4551] hover:text-[#3d6317] hover:bg-[#f1f0ea]'
                      }`}
                    >
                      {tool.code}. {tool.label}
                    </button>
                  </li>
                );
              })}

              {/* Standard Ready.gov Bottom Sidebar Items */}
              <li>
                <button
                  type="button"
                  onClick={() => setActiveView('frostai')}
                  className="w-full text-left px-3 py-2.5 text-[#3d4551] hover:text-[#3d6317] hover:bg-[#f1f0ea] cursor-pointer"
                >
                  Make a Plan
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => setActiveView('plowgrid')}
                  className="w-full text-left px-3 py-2.5 text-[#3d4551] hover:text-[#3d6317] hover:bg-[#f1f0ea] cursor-pointer"
                >
                  Frostline Business &amp; 511 Fleet
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => setActiveView('planner')}
                  className="w-full text-left px-3 py-2.5 text-[#3d4551] hover:text-[#3d6317] hover:bg-[#f1f0ea] cursor-pointer"
                >
                  Frostline Household &amp; Kids
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => setActiveView('community')}
                  className="w-full text-left px-3 py-2.5 text-[#3d4551] hover:text-[#3d6317] hover:bg-[#f1f0ea] cursor-pointer"
                >
                  Resources
                </button>
              </li>
            </ul>
          </aside>

          {/* RIGHT MAIN CONTENT COLUMN */}
          <div className="lg:col-span-9 bg-white px-4 sm:px-8 lg:px-10 py-8 space-y-6 min-w-0">
            {statusFeedback && (
              <div
                role="status"
                className="px-4 py-3 bg-[#f2f5ee] border-l-4 border-[#3d6317] flex items-center justify-between gap-4 text-xs text-[#1b1b1b]"
              >
                <span className="font-medium">{statusFeedback}</span>
                <button
                  type="button"
                  onClick={() => setStatusFeedback(null)}
                  className="text-[#3d6317] hover:underline font-bold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            )}

            {/* Operational Tool Sub-Header Bar when inside one of the 7 Frostline Tools */}
            {activeView !== 'landing' && (
              <div className="border border-[#d6d7d9] bg-[#f9f9f7] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e5e3dc] pb-2.5">
                  <div className="text-xs text-[#3d4551]">
                    <button
                      type="button"
                      onClick={() => setActiveView('landing')}
                      className="text-[#3d6317] underline font-bold hover:text-[#243d0c] cursor-pointer"
                    >
                      Winter Weather Guide
                    </button>
                    <span className="mx-1.5">/</span>
                    <span className="font-bold text-[#1b1b1b]">
                      Frostline Operational Tool ({activeView.toUpperCase()})
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveView('landing')}
                      className="px-3 py-1 text-xs font-bold bg-[#3d6317] hover:bg-[#2d4a10] text-white transition-colors cursor-pointer"
                    >
                      ← Return to Winter Weather Guide
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowCommandPalette(true)}
                      className="px-2.5 py-1 text-xs font-medium bg-white border border-[#d6d7d9] text-[#1b1b1b] hover:bg-[#f0f0f0] cursor-pointer"
                    >
                      ⌘K Search Tools
                    </button>
                  </div>
                </div>

                {/* Quick 01-07 Tool Switcher + RBAC Role Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {WORKSPACE_PAGES.map((page) => {
                      const active = isPageGroupActive(page.id);
                      return (
                        <button
                          key={page.id}
                          type="button"
                          onClick={() => setActiveView(page.id)}
                          className={`px-2.5 py-1 text-xs font-bold border transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#3d6317] border-[#3d6317] text-white'
                              : 'bg-white border-[#d6d7d9] text-[#3d6317] hover:bg-[#f2f5ee]'
                          }`}
                        >
                          {page.code}. {page.label.replace('Frostline ', '')}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-1">
                    {(['Citizen', 'Responder', 'Volunteer', 'Administrator'] as const).map(
                      (r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => handleSwitchRole(r)}
                          className={`px-2 py-1 text-[11px] font-bold border transition-colors cursor-pointer ${
                            currentUser.role === r
                              ? 'bg-[#1b1b1b] border-[#1b1b1b] text-white'
                              : 'bg-white border-[#d6d7d9] text-[#3d4551] hover:text-[#1b1b1b]'
                          }`}
                        >
                          {r}
                        </button>
                      )
                    )}
                    <button
                      type="button"
                      onClick={() => setActiveView('alerts')}
                      className="px-2 py-1 text-[11px] font-bold border border-[#c31c2e] bg-[#fbf3f4] text-[#c31c2e] hover:bg-[#c31c2e] hover:text-white transition-colors cursor-pointer"
                    >
                      Alerts ({unreadCount})
                    </button>
                  </div>
                </div>
              </div>
            )}

            {activeView === 'landing' && (
              <LandingPage
                incidents={incidents}
                resources={resources}
                assistanceRequests={assistanceRequests}
                weather={weather}
                onOpenCommandCenter={(tab) => {
                  setActiveView((tab as AppView) || 'command');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                onSelectDemoRoleAndEnter={async (role) => {
                  await handleSwitchRole(role);
                  setActiveView('command');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              />
            )}

            {activeView !== 'landing' && (
              <div className="text-[#1b1b1b]">
                {(activeView === 'command' || activeView === 'incidents') && (
                  <CommandCenterView
                    currentUser={currentUser}
                    viewMode={activeView === 'incidents' ? 'incidents' : 'overview'}
                    incidents={incidents}
                    resources={resources}
                    assistanceRequests={assistanceRequests}
                    plowCorridors={plowCorridors}
                    substationPolygons={substationPolygons}
                    nwsAlerts={nwsAlerts}
                    nwsSourceLabel={nwsSourceLabel}
                    auditLogs={auditLogs}
                    weather={weather}
                    weatherLoading={weatherLoading}
                    onRefreshWeather={fetchWeather}
                    onManageIncident={handleManageIncident}
                    onCorroborateIncident={handleCorroborateIncident}
                    onSwitchRole={handleSwitchRole}
                    onNavigateTab={(tab) => setActiveView(tab as AppView)}
                  />
                )}

                {(activeView === 'plowgrid' || activeView === 'lifelines') && (
                  <PlowAndGridOperationsView
                    currentUser={currentUser}
                    subPage={activeView === 'lifelines' ? 'lifelines' : 'plowgrid'}
                    onSwitchSubPage={(page) => setActiveView(page)}
                    plowCorridors={plowCorridors}
                    medicalLifelines={medicalLifelines}
                    ics213Requests={ics213Requests}
                    municipalInventory={municipalInventory}
                    onDispatchPlowSweep={handleDispatchPlowSweep}
                    onCreateIcs213Request={handleCreateIcs213Request}
                    onAdvanceIcs213Request={handleAdvanceIcs213Request}
                    onRegisterMedicalLifeline={handleRegisterMedicalLifeline}
                    onInterveneMedicalLifeline={handleInterveneMedicalLifeline}
                    onSwitchRole={handleSwitchRole}
                  />
                )}

                {activeView === 'report' && (
                  <IncidentReportPanel
                    incidents={incidents}
                    resources={resources}
                    assistanceRequests={assistanceRequests}
                    offlineQueue={offlineQueue}
                    isOfflineMode={isOfflineMode}
                    onToggleOfflineMode={setIsOfflineMode}
                    onSubmitIncident={handleSubmitIncident}
                    onCorroborateIncident={handleCorroborateIncident}
                    onSyncOfflineQueue={handleSyncOfflineQueue}
                    onNavigateToCommand={() => setActiveView('incidents')}
                  />
                )}

                {(activeView === 'frostai' || activeView === 'planner') && (
                  <FrostAiAndPlannerView
                    currentUser={currentUser}
                    authToken={authToken}
                    activeSubMode={activeView === 'planner' ? 'planner' : 'frostai'}
                    onSwitchSubMode={(m) => setActiveView(m)}
                  />
                )}

                {(activeView === 'community' ||
                  activeView === 'resources' ||
                  activeView === 'alerts') && (
                  <CommunityAndResourcesView
                    currentUser={currentUser}
                    activeTab={
                      activeView === 'resources'
                        ? 'resources'
                        : activeView === 'alerts'
                        ? 'alerts'
                        : 'community'
                    }
                    onSwitchTab={(t) => setActiveView(t)}
                    assistanceRequests={assistanceRequests}
                    resources={resources}
                    incidents={incidents}
                    notifications={notifications}
                    onCreateAssistanceRequest={handleCreateAssistanceRequest}
                    onRegisterVolunteer={handleRegisterVolunteer}
                    onMarkNotificationRead={handleMarkNotificationRead}
                    onBroadcastAnnouncement={handleBroadcastAnnouncement}
                    onSwitchRole={handleSwitchRole}
                  />
                )}

                {(activeView === 'calculators' || activeView === 'audit') && (
                  <WinterCalculatorsAndAuditView
                    activeSubTab={activeView === 'audit' ? 'audit' : 'calculators'}
                    onSwitchSubTab={(page) => setActiveView(page)}
                    onNavigateView={(toolView) => {
                      setActiveView(toolView as AppView);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                  />
                )}
              </div>
            )}
          </div>
        </div>
      </main>

      {/* Global Command Palette (⌘K / Ctrl+K) */}
      {showCommandPalette && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 pt-20 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Global Command Palette"
        >
          <div className="w-full max-w-xl bg-white border border-[#d6d7d9] shadow-2xl">
            <div className="p-3.5 border-b border-[#d6d7d9] flex items-center justify-between gap-3 bg-[#f9f9f7]">
              <input
                type="text"
                autoFocus
                value={commandSearch}
                onChange={(e) => setCommandSearch(e.target.value)}
                placeholder="Jump to Frostline tool (01–07), search incident ID (FG-INC-*), or switch role..."
                className="flex-1 bg-transparent text-sm text-[#1b1b1b] placeholder-[#5b616b] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowCommandPalette(false)}
                className="px-2.5 py-1 text-xs font-bold bg-[#3d6317] text-white cursor-pointer"
              >
                ESC
              </button>
            </div>

            <div className="p-4 max-h-[380px] overflow-y-auto space-y-4 text-xs">
              <div>
                <div className="text-[11px] font-bold uppercase text-[#3d6317] mb-2">
                  Frostline Operational Tools (01–07)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {matchingCmdPages.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setActiveView(p.id);
                        setShowCommandPalette(false);
                        setCommandSearch('');
                      }}
                      className="p-2.5 text-left bg-[#f9f9f7] hover:bg-[#f2f5ee] border border-[#d6d7d9] flex items-center justify-between cursor-pointer"
                    >
                      <span className="text-[#1b1b1b] font-bold">{p.label}</span>
                      <span className="font-mono text-[11px] text-[#3d6317]">Tool {p.code}</span>
                    </button>
                  ))}
                </div>
              </div>

              {matchingCmdIncidents.length > 0 && (
                <div>
                  <div className="text-[11px] font-bold uppercase text-[#3d6317] mb-2">
                    Active Winter Incidents (Jump to Triage)
                  </div>
                  <div className="space-y-1.5">
                    {matchingCmdIncidents.map((inc) => (
                      <button
                        key={inc.id}
                        type="button"
                        onClick={() => {
                          setActiveView('incidents');
                          setShowCommandPalette(false);
                          setCommandSearch('');
                        }}
                        className="w-full p-2.5 text-left bg-[#f9f9f7] hover:bg-[#f2f5ee] border border-[#d6d7d9] flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span className="truncate text-[#1b1b1b]">
                          <strong className="font-mono text-[#3d6317]">{inc.id}</strong> ·{' '}
                          {inc.title}
                        </span>
                        <span className="font-bold text-[11px] text-[#c31c2e] shrink-0">
                          {inc.severity}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Role & Demo Authentication Modal */}
      {showRoleModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="role-modal-title"
        >
          <div className="w-full max-w-lg bg-white border border-[#d6d7d9] p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#d6d7d9] pb-3">
              <div>
                <h2 id="role-modal-title" className="font-serif text-lg font-bold text-[#1b1b1b]">
                  Frostline Role Authentication &amp; Switcher
                </h2>
                <p className="text-xs text-[#3d4551] mt-0.5">
                  Server-verified HMAC Bearer token sessions enforce role-based access control
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowRoleModal(false)}
                className="px-3 py-1.5 text-xs font-bold bg-[#3d6317] text-white cursor-pointer"
              >
                Close
              </button>
            </div>

            <div className="space-y-2">
              {(Object.values(DEMO_USERS) as UserProfile[]).map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => handleSwitchRole(u.role)}
                  className={`w-full p-3.5 text-left border transition-colors flex items-center justify-between cursor-pointer ${
                    currentUser.role === u.role
                      ? 'bg-[#f2f5ee] border-[#3d6317] text-[#1b1b1b]'
                      : 'bg-white border-[#d6d7d9] text-[#3d4551] hover:bg-[#f9f9f7]'
                  }`}
                >
                  <div>
                    <div className="text-sm font-bold text-[#1b1b1b]">
                      {u.role} — {u.name}
                    </div>
                    <div className="text-xs text-[#5b616b] mt-0.5">
                      {u.badgeOrOrg} · {u.email}
                    </div>
                  </div>
                  <span className="text-xs font-bold text-[#3d6317]">
                    {currentUser.role === u.role ? 'Active Session' : 'Select Role →'}
                  </span>
                </button>
              ))}
            </div>

            <div className="pt-3 border-t border-[#d6d7d9] space-y-2.5 text-xs">
              <div className="flex items-center justify-between font-bold text-[11px] text-[#3d4551]">
                <span>FIREBASE AUTH &amp; CLOUD FIRESTORE PERSISTENCE</span>
                <span className="text-[#3d6317]">
                  {firestoreConnected ? 'Firestore Connected' : 'Local Mode'}
                </span>
              </div>
              {firebaseUser ? (
                <div className="p-3 bg-[#f9f9f7] border border-[#d6d7d9] flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[#1b1b1b] font-bold">
                      Signed in as {firebaseUser.displayName || firebaseUser.email}
                    </div>
                    <div className="text-[11px] text-[#3d6317]">
                      Incidents mirrored to Cloud Firestore (`ordinal-envelope-jggh3`)
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => signOutFirebase()}
                    className="px-2.5 py-1 bg-[#3d6317] text-white font-bold cursor-pointer"
                  >
                    Sign Out
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={async () => {
                    const user = await signInWithGooglePopup();
                    if (user) {
                      setStatusFeedback(
                        `Authenticated with Google (${user.email}) · Cloud Firestore persistence enabled.`
                      );
                    }
                  }}
                  className="w-full py-2.5 px-3 bg-[#3d6317] hover:bg-[#2d4a10] text-white font-bold cursor-pointer"
                >
                  Sign In with Google to Mirror Reports to Cloud Firestore
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 6. THREE-TIER FROSTLINE PLATFORM FOOTER (Zero Legal/Government Claims) */}
      <footer role="contentinfo" className="mt-auto">
        {/* Tier 1: Light-Gray Horizontal Navigation Bar */}
        <nav
          aria-label="Footer navigation"
          className="bg-[#f5f5f5] border-t border-[#e5e5e5] py-4"
        >
          <div className="max-w-[1160px] mx-auto px-4 sm:px-6">
            <ul className="flex flex-wrap items-center gap-x-8 gap-y-2 text-[14px] font-bold text-[#1b1b1b]">
              <li>
                <button
                  type="button"
                  onClick={() => setActiveView('landing')}
                  className="hover:underline cursor-pointer"
                >
                  Disasters and Emergencies
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => setActiveView('frostai')}
                  className="hover:underline cursor-pointer"
                >
                  Make a Plan
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => setActiveView('command')}
                  className="hover:underline cursor-pointer"
                >
                  Frostline Command
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => setActiveView('plowgrid')}
                  className="hover:underline cursor-pointer"
                >
                  511 Plow &amp; Lifelines
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => setActiveView('calculators')}
                  className="hover:underline cursor-pointer"
                >
                  Winter Safety Calculators
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => setActiveView('community')}
                  className="hover:underline cursor-pointer"
                >
                  Resources
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => setActiveView('audit')}
                  className="hover:underline text-[#3d6317] cursor-pointer"
                >
                  100-Item Engineering Audit
                </button>
              </li>
            </ul>
          </div>
        </nav>

        {/* Tier 2: Mid-Gray Logo, Quick Tool Badges & Contact Frostline Bar */}
        <div className="bg-[#dcdcdc] py-6">
          <div className="max-w-[1160px] mx-auto px-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            {/* Left: Frostline Green Checkmark Logo */}
            <a
              href="#top"
              onClick={(e) => {
                e.preventDefault();
                setActiveView('landing');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="inline-flex flex-col items-start select-none"
            >
              <div className="relative pr-12 pt-4">
                <svg
                  viewBox="0 0 90 44"
                  className="w-16 h-8 absolute -top-1 right-0"
                  aria-hidden="true"
                >
                  <path
                    d="M6 26 L24 38 L78 6"
                    fill="none"
                    stroke="#538200"
                    strokeWidth="6.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M24 27 L34 35 L84 12"
                    fill="none"
                    stroke="#3d6317"
                    strokeWidth="3.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <span className="text-[2.2rem] font-extrabold tracking-tight text-[#538200] leading-none font-sans">
                  Frostline
                </span>
              </div>
            </a>

            {/* Right: Quick Action Square Boxes & Report Hazard */}
            <div className="flex flex-col sm:items-end gap-2.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveView('plowgrid')}
                  aria-label="511 Plow Twin"
                  className="px-3 h-10 bg-[#c4c4c4] hover:bg-[#b0b0b0] text-[#1b1b1b] flex items-center justify-center font-bold text-xs cursor-pointer"
                >
                  511
                </button>
                <button
                  type="button"
                  onClick={() => setActiveView('calculators')}
                  aria-label="Winter Physics Calculators"
                  className="px-3 h-10 bg-[#c4c4c4] hover:bg-[#b0b0b0] text-[#1b1b1b] flex items-center justify-center font-bold text-xs cursor-pointer"
                >
                  CALC
                </button>
                <button
                  type="button"
                  onClick={() => setActiveView('audit')}
                  aria-label="100-Item Engineering Audit"
                  className="px-3 h-10 bg-[#c4c4c4] hover:bg-[#b0b0b0] text-[#1b1b1b] flex items-center justify-center font-bold text-xs cursor-pointer"
                >
                  100 AUDIT
                </button>
              </div>
              <button
                type="button"
                onClick={() => setActiveView('report')}
                className="text-[17px] font-bold text-[#1b1b1b] underline hover:text-[#3d6317] cursor-pointer"
              >
                Report a Winter Hazard
              </button>
            </div>
          </div>
        </div>

        {/* Tier 3: Deep Olive Green Frostline Platform Links & Live Sector Status Widget */}
        <div className="bg-[#3d6317] text-white py-10">
          <div className="max-w-[1160px] mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left 8 Columns: Frostline Emblem + 3-Column Tool Directory */}
            <div className="lg:col-span-8 space-y-6">
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 rounded-full bg-white text-[#3d6317] border-2 border-[#c5a059] flex items-center justify-center shrink-0 shadow">
                  <svg viewBox="0 0 48 48" className="w-10 h-10" aria-label="Frostline Emblem">
                    <circle
                      cx="24"
                      cy="24"
                      r="20"
                      fill="none"
                      stroke="#3d6317"
                      strokeWidth="2"
                      strokeDasharray="2 2"
                    />
                    <path
                      d="M24 10 L35 16 L35 26 C35 33, 24 38, 24 38 C24 38, 13 33, 13 26 L13 16 Z"
                      fill="#3d6317"
                    />
                    <path
                      d="M19 24 L23 28 L30 19"
                      fill="none"
                      stroke="#ffffff"
                      strokeWidth="3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </div>
                <div>
                  <div className="text-[19px] font-bold leading-snug">
                    Frostline Winter Resilience Platform
                  </div>
                  <div className="text-[14px] font-normal">
                    Community Winter Weather Preparedness, 511 Snowplow Telemetry &amp; Mutual Aid
                  </div>
                </div>
              </div>

              {/* 3-Column White Underlined Tool Links (Zero Legal/Government Links) */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-8 gap-y-2.5 text-[14px]">
                <ul className="space-y-2">
                  <li>
                    <button
                      type="button"
                      onClick={() => setActiveView('command')}
                      className="underline hover:text-[#e2e0d8] cursor-pointer text-left"
                    >
                      01. Command Map &amp; Radar
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => setActiveView('incidents')}
                      className="underline hover:text-[#e2e0d8] cursor-pointer text-left"
                    >
                      02. Responder Incident Triage
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => setActiveView('plowgrid')}
                      className="underline hover:text-[#e2e0d8] cursor-pointer text-left"
                    >
                      03. 511 Snowplow Digital Twin
                    </button>
                  </li>
                </ul>

                <ul className="space-y-2">
                  <li>
                    <button
                      type="button"
                      onClick={() => setActiveView('lifelines')}
                      className="underline hover:text-[#e2e0d8] cursor-pointer text-left"
                    >
                      04. Medical Power Lifelines
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => setActiveView('report')}
                      className="underline hover:text-[#e2e0d8] cursor-pointer text-left"
                    >
                      05. Citizen Hazard Reporting
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => setActiveView('frostai')}
                      className="underline hover:text-[#e2e0d8] cursor-pointer text-left"
                    >
                      06. FrostAI &amp; 72-Hour Planner
                    </button>
                  </li>
                </ul>

                <ul className="space-y-2">
                  <li>
                    <button
                      type="button"
                      onClick={() => setActiveView('community')}
                      className="underline hover:text-[#e2e0d8] cursor-pointer text-left"
                    >
                      07. Neighbor Mutual Aid &amp; Shelters
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => setActiveView('calculators')}
                      className="underline hover:text-[#e2e0d8] cursor-pointer text-left"
                    >
                      08. Winter Safety Calculators (6)
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => setActiveView('audit')}
                      className="underline hover:text-[#e2e0d8] font-bold cursor-pointer text-left"
                    >
                      09. 100-Item Engineering Audit
                    </button>
                  </li>
                </ul>
              </div>
            </div>

            {/* Right 4 Columns: Frostline Live Winter Sector Status Badge */}
            <div className="lg:col-span-4 flex lg:justify-end">
              <button
                type="button"
                onClick={() => setActiveView('alerts')}
                className="w-60 border border-white overflow-hidden text-center shadow-md cursor-pointer group"
                aria-label="Frostline Winter Sector Status"
              >
                <div className="bg-[#0071bc] px-4 py-3 text-white border-b border-white/40">
                  <div className="text-lg font-extrabold tracking-wider">FROSTLINE STATUS</div>
                  <div className="text-[10px] font-bold uppercase tracking-wider leading-tight mt-0.5">
                    LIVE WINTER WEATHER
                    <br />
                    TELEMETRY &amp; ALERTS
                  </div>
                </div>
                <div className="bg-[#112e51] group-hover:bg-[#1a4480] transition-colors px-4 py-5 text-white">
                  <div className="text-xs font-extrabold uppercase tracking-wide leading-snug">
                    {nwsAlerts.length > 0
                      ? `${nwsAlerts.length} ACTIVE WINTER ADVISORIES`
                      : 'SECTOR TELEMETRY ONLINE'}
                  </div>
                </div>
              </button>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
