import express, { type Request, type Response, type NextFunction } from 'express';
import http from 'http';
import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI, Modality, ThinkingLevel } from '@google/genai';
import {
  type AppNotification,
  type AssistanceRequest,
  type AuditLogEntry,
  calculateCorridorPassabilityIndex,
  calculateMedicalLifelineUrgency,
  canPerformAction,
  computeAuditHash,
  type EmergencyResource,
  type Ics213ResourceRequest,
  type IncidentRecord,
  type IncidentSeverity,
  type IncidentStatus,
  type MedicalLifelineRecord,
  type MunicipalInventorySnapshot,
  type NwsLiveAlert,
  type PlowCorridor,
  sanitizePublicLocation,
  type SubstationFeederPolygon,
  type UserProfile,
  type UserRole,
  validateIncidentSubmission,
  verifyAuditChainIntegrity,
  type WeatherSnapshot,
} from './src/utils/frostguardLogic.ts';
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
} from './src/data/frostguardSeed.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// In-memory cryptographic signing key for server-verified Bearer tokens
const SESSION_SECRET =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

interface TokenPayload {
  userId: string;
  role: UserRole;
  name: string;
  exp: number;
}

function signToken(user: UserProfile): string {
  const payload: TokenPayload = {
    userId: user.id,
    role: user.role,
    name: user.name,
    exp: Date.now() + 1000 * 60 * 60 * 12,
  };
  const base64Payload = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(base64Payload)
    .digest('base64url');
  return `${base64Payload}.${sig}`;
}

function verifyToken(token: string | undefined): UserProfile | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [base64Payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(base64Payload)
    .digest('base64url');
  if (
    sig.length !== expectedSig.length ||
    !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))
  ) {
    return null;
  }
  try {
    const payload = JSON.parse(
      Buffer.from(base64Payload, 'base64url').toString('utf8')
    ) as TokenPayload;
    if (Date.now() > payload.exp) return null;
    return DEMO_USERS[payload.role] || null;
  } catch {
    return null;
  }
}

// Server-side persistent state store
let incidentsStore: IncidentRecord[] = structuredClone(INITIAL_FG_INCIDENTS);
let assistanceStore: AssistanceRequest[] = structuredClone(INITIAL_ASSISTANCE_REQUESTS);
let resourcesStore: EmergencyResource[] = structuredClone(INITIAL_EMERGENCY_RESOURCES);
let notificationsStore: AppNotification[] = structuredClone(INITIAL_NOTIFICATIONS);
let auditLogsStore: AuditLogEntry[] = structuredClone(INITIAL_AUDIT_LOGS);
let plowCorridorsStore: PlowCorridor[] = structuredClone(INITIAL_PLOW_CORRIDORS);
let medicalLifelinesStore: MedicalLifelineRecord[] = structuredClone(INITIAL_MEDICAL_LIFELINES);
let substationPolygonsStore: SubstationFeederPolygon[] = structuredClone(
  INITIAL_SUBSTATION_POLYGONS
);
let ics213RequestsStore: Ics213ResourceRequest[] = structuredClone(INITIAL_ICS213_REQUESTS);
let municipalInventoryStore: MunicipalInventorySnapshot = structuredClone(
  INITIAL_MUNICIPAL_INVENTORY
);

// Real-Time Server-Sent Events (SSE) Subscribers
const sseClients = new Set<Response>();

function broadcastSseEvent(eventType: string, summary: string) {
  const payload = JSON.stringify({
    eventType,
    summary,
    timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ' CST',
    incidents: incidentsStore,
    assistanceRequests: assistanceStore,
    resources: resourcesStore,
    notifications: notificationsStore,
    auditLogs: auditLogsStore,
    plowCorridors: plowCorridorsStore,
    medicalLifelines: medicalLifelinesStore,
    substationPolygons: substationPolygonsStore,
    ics213Requests: ics213RequestsStore,
    municipalInventory: municipalInventoryStore,
  });
  for (const client of sseClients) {
    try {
      client.write(`event: state_sync\ndata: ${payload}\n\n`);
    } catch {
      sseClients.delete(client);
    }
  }
}

function appendChainedAuditLog(entry: {
  id: string;
  timestamp: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  targetId: string;
  detail: string;
}) {
  const prevHash = auditLogsStore.length > 0 ? auditLogsStore[0].entryHash : 'GENESIS_00000000';
  const entryHash = computeAuditHash(entry, prevHash);
  const chained: AuditLogEntry = {
    ...entry,
    prevHash,
    entryHash,
  };
  auditLogsStore = [chained, ...auditLogsStore];
  return chained;
}

function getAuthenticatedUser(req: Request): UserProfile | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  return verifyToken(authHeader.slice(7).trim());
}

function requireAuth(req: Request, res: Response, next: NextFunction) {
  const user = getAuthenticatedUser(req);
  if (!user) {
    res.status(401).json({
      error: 'Authentication required. Please select an active demo role or sign in.',
    });
    return;
  }
  (req as Request & { user?: UserProfile }).user = user;
  next();
}

function decodeWmoWeather(code: number): { text: string; warning: string } {
  if (code >= 71 && code <= 77) {
    return {
      text: 'Active Snowfall & Blowing Drift',
      warning: 'Winter Weather Advisory: Snow accumulation and reduced visibility on arterial bridges.',
    };
  }
  if (code === 85 || code === 86) {
    return {
      text: 'Heavy Snow Showers & Whiteout Gusts',
      warning: 'Winter Storm Warning: Heavy snow squalls and rapid drift formation.',
    };
  }
  if (code === 66 || code === 67 || code === 56 || code === 57) {
    return {
      text: 'Freezing Rain & Glaze Ice Accretion',
      warning: 'Ice Storm Warning: High risk of black ice on roadways and overhead power line arcing.',
    };
  }
  if (code <= 3) {
    return {
      text: 'Arctic Clear / High-Pressure Cold Dome',
      warning: 'Wind Chill Advisory: Sub-freezing air mass; monitor indoor plumbing and exposed skin.',
    };
  }
  return {
    text: 'Overcast Winter Front',
    warning: 'Monitor local municipal road conditions and sub-freezing overnight lows.',
  };
}

// Deterministic safety-hardened FrostAI fallback grounded in live server telemetry
function buildDeterministicFrostAiResponse(prompt: string, role: UserRole): string {
  const q = prompt.toLowerCase();
  const safetyFooter =
    '\n\n**Safety Notice:** FrostAI is an informational decision-support tool, not an emergency dispatch service or medical provider. If you or someone near you faces immediate danger, medical distress, or suspected carbon monoxide poisoning, evacuate if necessary and contact your local emergency services immediately.';

  const openSheltersSummary = resourcesStore
    .slice(0, 3)
    .map((r) => `${r.name} (${r.capacityMax - r.capacityCurrent} open spaces at ${r.address})`)
    .join('; ');
  const corridorSummary = plowCorridorsStore
    .map((c) => `${c.routeName}: Passability ${c.passabilityIndex}/100 (${c.snowDepthInches}" snow)`)
    .join(' · ');

  if (
    q.includes('summarize') ||
    q.includes('responder') ||
    q.includes('queue') ||
    q.includes('pattern')
  ) {
    const active = incidentsStore.filter((i) => i.status !== 'Resolved');
    const unverified = active.filter((i) => !i.verified);
    const critical = active.filter((i) => i.severity === 'Critical');
    return (
      `### Operational Incident & Telemetry Briefing (${role} View)\n` +
      `- **Active Incidents:** ${active.length} total (${critical.length} Critical, ${unverified.length} awaiting responder verification).\n` +
      `- **Highest Priority Verified Incident:** \`FG-INC-1042\` — Substation Feeder 7B Icing Fault at North Lyndale Ave & 26th St N (~420 households unpowered; Utility Line Crew Alpha + Mobile Warming Van 2 assigned).\n` +
      `- **Unverified Reports Requiring Triage:** ${
        unverified.map((u) => `\`${u.id}\` (${u.title} at ${u.locationName})`).join('; ') ||
        'None pending'
      }.\n` +
      `- **511 Arterial Passability:** ${corridorSummary}.\n` +
      `- **Available Shelter Berths:** ${openSheltersSummary}.` +
      safetyFooter
    );
  }

  if (q.includes('power') || q.includes('outage') || q.includes('heat') || q.includes('pipe')) {
    return (
      `### Safe Actions During a Winter Power or Heating Outage\n` +
      `1. **Consolidate Into One Interior Micro-Climate Room:** Close off unused rooms, choose an interior room with minimal windows, hang blankets over glass, and seal door thresholds with rolled towels.\n` +
      `2. **Prevent Carbon Monoxide Poisoning:** **Never** use gas stoves, ovens, charcoal grills, camp stoves, or portable generators indoors or within 20 feet of windows/doors. Ensure outdoor furnace flues are cleared of snowdrifts.\n` +
      `3. **Protect Indoor Plumbing Below 45°F:** Open kitchen and bathroom sink cabinets and maintain a 45–95 mL/min faucet drip to prevent ice expansion bursts.\n` +
      `4. **Live Open Warming Centers:** ${openSheltersSummary}.` +
      safetyFooter
    );
  }

  if (
    q.includes('ice') ||
    q.includes('road') ||
    q.includes('drive') ||
    q.includes('car') ||
    q.includes('vehicle') ||
    q.includes('plow')
  ) {
    return (
      `### Icy Road, 511 Plow Corridors & Stranded Vehicle Guidance\n` +
      `1. **Current 511 Corridor Telemetry:** ${corridorSummary}.\n` +
      `2. **If Stranded in a Vehicle:** Stay inside your vehicle so rescuers and plows can locate you; walking in whiteout wind chills increases disorientation and hypothermia risk.\n` +
      `3. **Exhaust Pipe Clearance (Critical):** Before running the engine for 10 minutes each hour to stay warm, physically inspect and clear all snow and ice from the tailpipe to prevent lethal carbon monoxide buildup inside the cabin.\n` +
      `4. **Snow Emergency Parking:** Check Page 03 (511 Plow & Parking) to ensure your vehicle is clear of active Day 1 Night Plow Arterials or Day 2/3 curb sweeps.` +
      safetyFooter
    );
  }

  return (
    `### Winter Preparedness & Live Situational Guidance\n` +
    `- **Current Operational Picture:** ${
      incidentsStore.filter((i) => i.status !== 'Resolved').length
    } active winter incidents, ${plowCorridorsStore.length} tracked 511 snowplow corridors, and ${
      resourcesStore.length
    } warming/medical facilities.\n` +
    `- **Open Warming Shelters:** ${openSheltersSummary}.\n` +
    `- **72-Hour Essentials:** Maintain at least 3 gallons of unfrozen indoor drinking water per person, ready-to-eat high-calorie foods, wool/synthetic layering, a battery-powered UL-2034 CO alarm, and backup power banks.` +
    safetyFooter
  );
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  // 0. Real-Time Server-Sent Events (SSE) Live Operations Stream
  app.get('/api/stream', (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    res.write(
      `event: connected\ndata: ${JSON.stringify({
        status: 'SSE Live Stream Connected',
        headHash: auditLogsStore[0]?.entryHash || 'GENESIS_00000000',
      })}\n\n`
    );

    sseClients.add(res);
    const heartbeat = setInterval(() => {
      try {
        res.write(': keep-alive\n\n');
      } catch {
        clearInterval(heartbeat);
        sseClients.delete(res);
      }
    }, 20000);

    req.on('close', () => {
      clearInterval(heartbeat);
      sseClients.delete(res);
    });
  });

  // 1. Auth Endpoints
  app.get('/api/auth/roles', (_req: Request, res: Response) => {
    res.json({
      demoMode: true,
      roles: Object.values(DEMO_USERS),
    });
  });

  app.post('/api/auth/demo-login', (req: Request, res: Response) => {
    const requestedRole = req.body?.role as UserRole | undefined;
    if (!requestedRole || !DEMO_USERS[requestedRole]) {
      res
        .status(400)
        .json({ error: 'Select a valid role: Citizen, Responder, Volunteer, or Administrator.' });
      return;
    }
    const profile = DEMO_USERS[requestedRole];
    const token = signToken(profile);
    res.json({
      token,
      user: profile,
      demoNotice:
        'Authenticated via FROSTGUARD Hackathon Demo Role Session (server-signed HMAC Bearer token).',
    });
  });

  // 2. Unified State Bootstrap Endpoint + Tamper-Evident Audit Chain Verification
  app.get('/api/state', (_req: Request, res: Response) => {
    res.json({
      incidents: incidentsStore,
      assistanceRequests: assistanceStore,
      resources: resourcesStore,
      notifications: notificationsStore,
      auditLogs: auditLogsStore,
      plowCorridors: plowCorridorsStore,
      medicalLifelines: medicalLifelinesStore,
      substationPolygons: substationPolygonsStore,
      ics213Requests: ics213RequestsStore,
      municipalInventory: municipalInventoryStore,
      auditIntegrity: verifyAuditChainIntegrity(auditLogsStore),
    });
  });

  app.get('/api/audit/verify', (_req: Request, res: Response) => {
    const verification = verifyAuditChainIntegrity(auditLogsStore);
    res.json({
      ...verification,
      verifiedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) + ' CST',
    });
  });

  // 2b. Live National Weather Service (NWS) Active CAP Alerts Feed + Transparent Fallback
  app.get('/api/nws-alerts', async (req: Request, res: Response) => {
    const lat = Number(req.query.lat) || 44.9778;
    const lng = Number(req.query.lng) || -93.265;
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4500);
      const nwsRes = await fetch(
        `https://api.weather.gov/alerts/active?point=${lat.toFixed(4)},${lng.toFixed(4)}`,
        {
          headers: {
            'User-Agent': '(frostguard-winter-eoc, command@frostguard.example.org)',
            Accept: 'application/geo+json',
          },
          signal: controller.signal,
        }
      );
      clearTimeout(timeout);
      if (!nwsRes.ok) {
        throw new Error(`NWS HTTP ${nwsRes.status}`);
      }
      const data = (await nwsRes.json()) as {
        features?: Array<{
          id?: string;
          properties?: {
            event?: string;
            headline?: string;
            severity?: string;
            areaDesc?: string;
            effective?: string;
          };
        }>;
      };
      const features = data.features || [];
      if (features.length > 0) {
        const mapped: NwsLiveAlert[] = features.slice(0, 3).map((f, idx) => ({
          id: f.id || `NWS-LIVE-${idx}`,
          event: f.properties?.event || 'Active NWS Advisory',
          headline:
            f.properties?.headline ||
            `${f.properties?.event || 'Weather Alert'} active for ${
              f.properties?.areaDesc || 'Selected Sector'
            }`,
          severity: f.properties?.severity || 'Moderate',
          areaDesc: f.properties?.areaDesc || `${lat.toFixed(2)}°N, ${lng.toFixed(2)}°W`,
          effective: f.properties?.effective
            ? new Date(f.properties.effective).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              })
            : 'Active Now',
          isLiveNwsApi: true,
        }));
        res.json({
          source: 'Live Frostline Weather Alert Feed',
          isLiveNwsApi: true,
          alerts: mapped,
        });
        return;
      }

      res.json({
        source:
          'Live Frostline Weather Alert Feed — Showing Sector Winter Exercise Bulletin',
        isLiveNwsApi: true,
        alerts: [
          {
            id: 'FG-DRILL-01',
            event: 'Winter Snow Emergency — Day 1 Night Plow Phase (Active Sector Drill)',
            headline:
              'Live weather telemetry feed reports 0 active severe storm warnings at this coordinate right now; Frostline Sector Winter Exercise Bulletin is active.',
            severity: 'Moderate',
            areaDesc: 'Priority 1 & 2 Snowplow Corridors',
            effective: 'Active Exercise',
            isLiveNwsApi: false,
          },
        ],
      });
    } catch {
      res.json({
        source: 'Simulated Municipal Winter Bulletin (NWS CAP Feed Unreachable)',
        isLiveNwsApi: false,
        alerts: [
          {
            id: 'NWS-SIM-01',
            event: 'Simulated Blizzard & Sub-Zero Wind Chill Exercise',
            headline:
              'Simulated Winter Storm Exercise: 35 mph gusts, Feeder 7B icing fault, and Day 1 Night Plow restrictions in effect.',
            severity: 'Severe',
            areaDesc: 'Minneapolis Metro Sector (Hennepin County)',
            effective: '06:00 CST',
            isLiveNwsApi: false,
          },
        ],
      });
    }
  });

  // 3. Real Weather API Endpoint (Open-Meteo live meteorological feed + transparent labeled fallback)
  app.get('/api/weather', async (req: Request, res: Response) => {
    const lat = Number(req.query.lat) || 44.9778;
    const lng = Number(req.query.lng) || -93.265;
    const locationLabel =
      typeof req.query.label === 'string' && req.query.label.trim().length > 0
        ? req.query.label.trim()
        : 'Minneapolis Metro Sector (44.98°N, 93.27°W)';

    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(
        lat
      )}&longitude=${encodeURIComponent(
        lng
      )}&current=temperature_2m,apparent_temperature,wind_speed_10m,wind_gusts_10m,snowfall,weather_code&hourly=temperature_2m,wind_speed_10m,precipitation_probability&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=auto&forecast_days=1`;

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const response = await fetch(url, { signal: controller.signal });
      clearTimeout(timeout);

      if (!response.ok) {
        throw new Error(`Open-Meteo HTTP ${response.status}`);
      }

      const data = (await response.json()) as {
        current?: {
          temperature_2m?: number;
          apparent_temperature?: number;
          wind_speed_10m?: number;
          wind_gusts_10m?: number;
          snowfall?: number;
          weather_code?: number;
        };
        hourly?: {
          time?: string[];
          temperature_2m?: number[];
          wind_speed_10m?: number[];
          precipitation_probability?: number[];
        };
      };

      const tempF = Math.round((data.current?.temperature_2m ?? 18) * 10) / 10;
      const tempC = Math.round((tempF - 32) * (5 / 9) * 10) / 10;
      const apparentF = Math.round((data.current?.apparent_temperature ?? tempF - 12) * 10) / 10;
      const windMph = Math.round((data.current?.wind_speed_10m ?? 16) * 10) / 10;
      const gustsMph = Math.round((data.current?.wind_gusts_10m ?? windMph + 9) * 10) / 10;
      const snowfallCm = Math.round((data.current?.snowfall ?? 0) * 10) / 10;
      const wmo = decodeWmoWeather(data.current?.weather_code ?? 71);

      const hourlyForecast: WeatherSnapshot['hourlyForecast'] = [];
      const times = data.hourly?.time ?? [];
      const temps = data.hourly?.temperature_2m ?? [];
      const winds = data.hourly?.wind_speed_10m ?? [];
      const probs = data.hourly?.precipitation_probability ?? [];

      for (let i = 0; i < Math.min(24, times.length); i += 3) {
        const rawTime = times[i] || '';
        const timePart = rawTime.includes('T') ? rawTime.split('T')[1] : `${i}:00`;
        hourlyForecast.push({
          timeLabel: timePart,
          tempF: Math.round(temps[i] ?? tempF),
          windMph: Math.round(winds[i] ?? windMph),
          snowChancePct: Math.round(probs[i] ?? 20),
        });
      }

      const snapshot: WeatherSnapshot = {
        locationLabel,
        lat,
        lng,
        isLiveApi: true,
        sourceLabel: 'Live Open-Meteo Meteorological API Feed',
        temperatureC: tempC,
        temperatureF: tempF,
        apparentTemperatureF: apparentF,
        windSpeedMph: windMph,
        windGustsMph: gustsMph,
        snowfallCm,
        conditionText: wmo.text,
        winterWarning: wmo.warning,
        fetchedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        hourlyForecast,
      };
      res.json(snapshot);
    } catch {
      const fallback: WeatherSnapshot = {
        locationLabel,
        lat,
        lng,
        isLiveApi: false,
        sourceLabel: 'Simulated Winter Storm Dataset (External Weather API Unreachable)',
        temperatureC: -14.4,
        temperatureF: 6.0,
        apparentTemperatureF: -16.5,
        windSpeedMph: 26.0,
        windGustsMph: 38.0,
        snowfallCm: 4.2,
        conditionText: 'Simulated Blizzard Benchmark — Blowing Snow & Freezing Drift',
        winterWarning:
          'Simulated Winter Storm Warning (Demo Dataset): Sub-zero wind chill and heavy drift accumulation.',
        fetchedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        hourlyForecast: [
          { timeLabel: '06:00', tempF: 8, windMph: 22, snowChancePct: 80 },
          { timeLabel: '09:00', tempF: 6, windMph: 26, snowChancePct: 85 },
          { timeLabel: '12:00', tempF: 9, windMph: 24, snowChancePct: 70 },
          { timeLabel: '15:00', tempF: 7, windMph: 28, snowChancePct: 75 },
          { timeLabel: '18:00', tempF: 3, windMph: 31, snowChancePct: 90 },
          { timeLabel: '21:00', tempF: -1, windMph: 27, snowChancePct: 65 },
        ],
      };
      res.json(fallback);
    }
  });

  // 4. Incident Submission (Citizen or any authenticated user)
  app.post('/api/incidents', requireAuth, (req: Request, res: Response) => {
    const user = (req as Request & { user: UserProfile }).user;
    if (!canPerformAction(user.role, 'submit_incident')) {
      res.status(403).json({ error: 'Current role is not authorized to submit incidents.' });
      return;
    }

    const validation = validateIncidentSubmission(req.body);
    if (!validation.valid) {
      res
        .status(400)
        .json({ error: 'Please correct the highlighted fields.', errors: validation.errors });
      return;
    }

    const newId = `FG-INC-${1050 + incidentsStore.length}`;
    const timestamp =
      new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ' CST';

    const created: IncidentRecord = {
      id: newId,
      category: req.body.category,
      title: String(req.body.title).trim(),
      description: String(req.body.description).trim(),
      locationName: String(req.body.locationName).trim(),
      lat: Number(req.body.lat),
      lng: Number(req.body.lng),
      severity: req.body.severity as IncidentSeverity,
      status: 'Submitted',
      verified: false,
      reportedBy: `${user.name} (${user.role})`,
      reportedAt: timestamp,
      assignedTeam: null,
      photoCaption: req.body.photoCaption ? String(req.body.photoCaption).trim() : undefined,
      corroboratedByCount: 1,
      dataOrigin: 'User-Submitted',
      updates: [
        {
          id: `UPD-${Date.now()}`,
          incidentId: newId,
          timestamp,
          actorName: user.name,
          actorRole: user.role,
          newStatus: 'Submitted',
          note: 'Citizen report submitted; queued for responder verification.',
        },
      ],
    };

    incidentsStore = [created, ...incidentsStore];

    notificationsStore = [
      {
        id: `NOTIF-${Date.now()}`,
        category: 'New incident report',
        title: `New Unverified Report Logged (${newId})`,
        message: `${created.category}: "${created.title}" at ${created.locationName} (${created.severity}). Awaiting responder verification.`,
        timestamp,
        read: false,
        relatedEntityId: newId,
      },
      ...notificationsStore,
    ];

    appendChainedAuditLog({
      id: `AUD-${904 + auditLogsStore.length}`,
      timestamp,
      actorName: user.name,
      actorRole: user.role,
      action: 'SUBMIT_INCIDENT',
      targetId: newId,
      detail: `Submitted unverified report "${created.title}" (${created.category}).`,
    });

    broadcastSseEvent('SUBMIT_INCIDENT', `New incident ${newId} logged at ${created.locationName}`);

    res.status(201).json({
      incident: created,
      notifications: notificationsStore,
      auditLogs: auditLogsStore,
    });
  });

  // 4b. Corroborate an Existing Incident (Spatial Duplicate Prevention)
  app.post('/api/incidents/:id/corroborate', requireAuth, (req: Request, res: Response) => {
    const user = (req as Request & { user: UserProfile }).user;
    const incidentId = req.params.id;
    const existing = incidentsStore.find((i) => i.id === incidentId);
    if (!existing) {
      res.status(404).json({ error: `Incident ${incidentId} not found.` });
      return;
    }

    const timestamp =
      new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ' CST';
    const noteText =
      req.body?.note && String(req.body.note).trim().length > 0
        ? String(req.body.note).trim()
        : 'Field corroboration report attached by nearby witness.';

    const updated: IncidentRecord = {
      ...existing,
      corroboratedByCount: (existing.corroboratedByCount || 1) + 1,
      updates: [
        ...existing.updates,
        {
          id: `UPD-${Date.now()}`,
          incidentId,
          timestamp,
          actorName: user.name,
          actorRole: user.role,
          previousStatus: existing.status,
          newStatus: existing.status,
          note: `Corroborated (#${(existing.corroboratedByCount || 1) + 1}): ${noteText}`,
        },
      ],
    };

    incidentsStore = incidentsStore.map((i) => (i.id === incidentId ? updated : i));

    appendChainedAuditLog({
      id: `AUD-${904 + auditLogsStore.length}`,
      timestamp,
      actorName: user.name,
      actorRole: user.role,
      action: 'CORROBORATE_INCIDENT',
      targetId: incidentId,
      detail: `Added witness corroboration (#${updated.corroboratedByCount}) to ${incidentId}.`,
    });

    broadcastSseEvent('CORROBORATE_INCIDENT', `Corroborated incident ${incidentId}`);

    res.json({
      incident: updated,
      incidents: incidentsStore,
      auditLogs: auditLogsStore,
    });
  });

  // 5. Responder / Administrator Incident Verification & Status Management
  app.patch('/api/incidents/:id/manage', requireAuth, (req: Request, res: Response) => {
    const user = (req as Request & { user: UserProfile }).user;
    if (!canPerformAction(user.role, 'update_incident_status')) {
      res.status(403).json({
        error: `Access denied: Role "${user.role}" cannot verify, assign, or modify operational incident status. Switch to Responder or Administrator role.`,
      });
      return;
    }

    const incidentId = req.params.id;
    const existing = incidentsStore.find((i) => i.id === incidentId);
    if (!existing) {
      res.status(404).json({ error: `Incident ${incidentId} not found.` });
      return;
    }

    const newStatus = (req.body.status as IncidentStatus) || existing.status;
    const newSeverity = (req.body.severity as IncidentSeverity) || existing.severity;
    const verified =
      typeof req.body.verified === 'boolean'
        ? req.body.verified
        : newStatus === 'Verified' ||
          newStatus === 'Assigned' ||
          newStatus === 'In progress' ||
          newStatus === 'Resolved'
        ? true
        : existing.verified;
    const assignedTeam =
      req.body.assignedTeam !== undefined
        ? req.body.assignedTeam
          ? String(req.body.assignedTeam).trim()
          : null
        : existing.assignedTeam;
    const note =
      req.body.note && String(req.body.note).trim().length > 0
        ? String(req.body.note).trim()
        : `Updated status to ${newStatus}${assignedTeam ? ` (Assigned: ${assignedTeam})` : ''}.`;

    const timestamp =
      new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ' CST';

    const updatedIncident: IncidentRecord = {
      ...existing,
      status: newStatus,
      severity: newSeverity,
      verified,
      assignedTeam,
      dataOrigin: verified ? 'Responder-Verified' : existing.dataOrigin,
      updates: [
        ...existing.updates,
        {
          id: `UPD-${Date.now()}`,
          incidentId,
          timestamp,
          actorName: user.name,
          actorRole: user.role,
          previousStatus: existing.status,
          newStatus,
          note,
        },
      ],
    };

    incidentsStore = incidentsStore.map((i) => (i.id === incidentId ? updatedIncident : i));

    notificationsStore = [
      {
        id: `NOTIF-${Date.now()}`,
        category: 'Incident status change',
        title: `${incidentId} Updated to "${newStatus}"`,
        message: `${user.name} (${user.role}) updated ${updatedIncident.title}: ${note}`,
        timestamp,
        read: false,
        relatedEntityId: incidentId,
      },
      ...notificationsStore,
    ];

    appendChainedAuditLog({
      id: `AUD-${904 + auditLogsStore.length}`,
      timestamp,
      actorName: user.name,
      actorRole: user.role,
      action: verified && !existing.verified ? 'VERIFY_INCIDENT' : 'UPDATE_INCIDENT',
      targetId: incidentId,
      detail: `Status: ${existing.status} -> ${newStatus}; Verified: ${verified}; Team: ${
        assignedTeam || 'Unassigned'
      }`,
    });

    broadcastSseEvent('UPDATE_INCIDENT', `${incidentId} updated to ${newStatus}`);

    res.json({
      incident: updatedIncident,
      notifications: notificationsStore,
      auditLogs: auditLogsStore,
    });
  });

  // 6. Community Assistance Request Creation & Volunteer Participation
  app.post('/api/assistance', requireAuth, (req: Request, res: Response) => {
    const user = (req as Request & { user: UserProfile }).user;
    const { category, title, description, approximateLocation, urgency, lat, lng } = req.body || {};

    if (
      !title ||
      String(title).trim().length < 4 ||
      !description ||
      String(description).trim().length < 8 ||
      !approximateLocation
    ) {
      res.status(400).json({
        error:
          'Provide a clear request title, description, and approximate neighborhood location.',
      });
      return;
    }

    const safeLocation = sanitizePublicLocation(String(approximateLocation));
    const newId = `FG-AID-${305 + assistanceStore.length}`;
    const created: AssistanceRequest = {
      id: newId,
      category: category || 'Delivering essential supplies',
      title: String(title).trim(),
      description: String(description).trim(),
      approximateLocation: safeLocation,
      lat: Number(lat) || 44.982,
      lng: Number(lng) || -93.268,
      urgency: urgency || 'Standard',
      status: 'Open',
      requesterDisplayName: user.name,
      assignedVolunteers: [],
      moderationVerified: user.role === 'Responder' || user.role === 'Administrator',
      createdAt: 'Just now',
      safetyNotice:
        'Community volunteers provide non-hazardous support only. Exact street numbers are masked for resident privacy.',
      dataOrigin: 'User-Submitted',
    };

    assistanceStore = [created, ...assistanceStore];

    const timestamp =
      new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ' CST';
    notificationsStore = [
      {
        id: `NOTIF-${Date.now()}`,
        category: 'Community assistance update',
        title: `New Community Assistance Request (${newId})`,
        message: `${created.title} near ${created.approximateLocation}.`,
        timestamp,
        read: false,
        relatedEntityId: newId,
      },
      ...notificationsStore,
    ];

    appendChainedAuditLog({
      id: `AUD-${904 + auditLogsStore.length}`,
      timestamp,
      actorName: user.name,
      actorRole: user.role,
      action: 'CREATE_MUTUAL_AID',
      targetId: newId,
      detail: `Created masked mutual aid request "${created.title}" at ${safeLocation}.`,
    });

    broadcastSseEvent('CREATE_MUTUAL_AID', `Mutual aid ${newId} published`);

    res.status(201).json({
      assistanceRequest: created,
      notifications: notificationsStore,
      auditLogs: auditLogsStore,
    });
  });

  app.post('/api/assistance/:id/volunteer', requireAuth, (req: Request, res: Response) => {
    const user = (req as Request & { user: UserProfile }).user;
    if (!canPerformAction(user.role, 'register_volunteer_interest')) {
      res.status(403).json({
        error:
          'Switch to Volunteer, Responder, or Administrator role to register volunteer assistance.',
      });
      return;
    }

    const reqId = req.params.id;
    const target = assistanceStore.find((a) => a.id === reqId);
    if (!target) {
      res.status(404).json({ error: 'Assistance request not found.' });
      return;
    }

    const alreadyJoined = target.assignedVolunteers.includes(user.name);
    const updatedVolunteers = alreadyJoined
      ? target.assignedVolunteers
      : [...target.assignedVolunteers, user.name];

    const updated: AssistanceRequest = {
      ...target,
      assignedVolunteers: updatedVolunteers,
      status: req.body?.markCompleted ? 'Completed' : 'Volunteer Interested',
    };

    assistanceStore = assistanceStore.map((a) => (a.id === reqId ? updated : a));

    const timestamp =
      new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ' CST';
    notificationsStore = [
      {
        id: `NOTIF-${Date.now()}`,
        category: 'Community assistance update',
        title: `Volunteer Registered for ${reqId}`,
        message: `${user.name} (${user.role}) registered for "${target.title}".`,
        timestamp,
        read: false,
        relatedEntityId: reqId,
      },
      ...notificationsStore,
    ];

    appendChainedAuditLog({
      id: `AUD-${904 + auditLogsStore.length}`,
      timestamp,
      actorName: user.name,
      actorRole: user.role,
      action: req.body?.markCompleted ? 'COMPLETE_MUTUAL_AID' : 'REGISTER_VOLUNTEER',
      targetId: reqId,
      detail: `${user.name} updated mutual aid ${reqId} (${updated.status}).`,
    });

    broadcastSseEvent('UPDATE_MUTUAL_AID', `${reqId} updated by ${user.name}`);

    res.json({
      assistanceRequest: updated,
      notifications: notificationsStore,
      auditLogs: auditLogsStore,
    });
  });

  // 7. Administrator Broadcast Endpoint (RBAC Protected)
  app.post('/api/admin/broadcast', requireAuth, (req: Request, res: Response) => {
    const user = (req as Request & { user: UserProfile }).user;
    if (!canPerformAction(user.role, 'broadcast_admin_announcement')) {
      res.status(403).json({
        error: 'Only Administrators or Responders may issue system-wide operational announcements.',
      });
      return;
    }

    const { title, message } = req.body || {};
    if (
      !title ||
      String(title).trim().length < 3 ||
      !message ||
      String(message).trim().length < 5
    ) {
      res.status(400).json({ error: 'Enter both an announcement title and message.' });
      return;
    }

    const timestamp =
      new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ' CST';
    const notif: AppNotification = {
      id: `NOTIF-${Date.now()}`,
      category: 'Administrative announcement',
      title: String(title).trim(),
      message: String(message).trim(),
      timestamp,
      read: false,
    };

    notificationsStore = [notif, ...notificationsStore];
    appendChainedAuditLog({
      id: `AUD-${904 + auditLogsStore.length}`,
      timestamp,
      actorName: user.name,
      actorRole: user.role,
      action: 'ADMIN_ANNOUNCEMENT',
      targetId: notif.id,
      detail: `Issued announcement: "${notif.title}"`,
    });

    broadcastSseEvent('ADMIN_ANNOUNCEMENT', `Bulletin: ${notif.title}`);

    res.status(201).json({
      notifications: notificationsStore,
      auditLogs: auditLogsStore,
    });
  });

  // 7b. 511 Snowplow Corridor Sweep & Pre-Wet Brine Dispatch
  app.post('/api/plow-corridors/:id/sweep', requireAuth, (req: Request, res: Response) => {
    const user = (req as Request & { user: UserProfile }).user;
    if (!canPerformAction(user.role, 'assign_responder_team')) {
      res.status(403).json({
        error: `Role "${user.role}" cannot dispatch municipal 511 snowplow or brine sweeps. Switch to Responder or Administrator.`,
      });
      return;
    }

    const corridorId = req.params.id;
    const existing = plowCorridorsStore.find((c) => c.id === corridorId);
    if (!existing) {
      res.status(404).json({ error: `Plow corridor ${corridorId} not found.` });
      return;
    }

    const newSnowDepth = 0.3;
    const newLastPlowed = 0.1;
    const newPassability = calculateCorridorPassabilityIndex(
      newSnowDepth,
      existing.pavementTempF,
      true,
      newLastPlowed
    );

    const updatedCorridor: PlowCorridor = {
      ...existing,
      operatorStatus: 'Cleared & Salted',
      snowDepthInches: newSnowDepth,
      treatedWithBrine: true,
      lastPlowedHoursAgo: newLastPlowed,
      passabilityIndex: newPassability,
      dataOrigin: 'Responder-Verified',
    };

    plowCorridorsStore = plowCorridorsStore.map((c) =>
      c.id === corridorId ? updatedCorridor : c
    );

    // Deduct realistic salt & brine usage from municipal inventory
    municipalInventoryStore = {
      ...municipalInventoryStore,
      roadSaltTonsAvailable: Math.max(0, municipalInventoryStore.roadSaltTonsAvailable - 12),
      mgcl2BrineGallonsAvailable: Math.max(
        0,
        municipalInventoryStore.mgcl2BrineGallonsAvailable - 240
      ),
    };

    const timestamp =
      new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ' CST';
    notificationsStore = [
      {
        id: `NOTIF-${Date.now()}`,
        category: 'Incident status change',
        title: `511 Plow & Brine Sweep Completed (${existing.routeName})`,
        message: `${user.name} dispatched ${existing.assignedTruckCallsign}. Passability Index restored to ${newPassability}/100.`,
        timestamp,
        read: false,
        relatedEntityId: corridorId,
      },
      ...notificationsStore,
    ];

    appendChainedAuditLog({
      id: `AUD-${904 + auditLogsStore.length}`,
      timestamp,
      actorName: user.name,
      actorRole: user.role,
      action: 'DISPATCH_511_PLOW_SWEEP',
      targetId: corridorId,
      detail: `Cleared & brined ${existing.routeName}; Passability Index ${existing.passabilityIndex} -> ${newPassability}.`,
    });

    broadcastSseEvent('DISPATCH_511_PLOW_SWEEP', `511 sweep completed on ${existing.routeName}`);

    res.json({
      corridor: updatedCorridor,
      plowCorridors: plowCorridorsStore,
      municipalInventory: municipalInventoryStore,
      notifications: notificationsStore,
      auditLogs: auditLogsStore,
    });
  });

  // 7c. Confidential Medical Lifeline Registration & Responder Mobile Power Intervention
  app.post('/api/medical-lifelines', requireAuth, (req: Request, res: Response) => {
    const user = (req as Request & { user: UserProfile }).user;
    const {
      approximateBlock,
      substationFeeder,
      medicalDevice,
      batteryHoursRemaining,
      substationEtrHours,
      indoorTempF,
    } = req.body || {};

    if (!approximateBlock || String(approximateBlock).trim().length < 4) {
      res.status(400).json({ error: 'Provide an approximate block or neighborhood location.' });
      return;
    }

    const batt = Math.max(0.5, Number(batteryHoursRemaining) || 2.5);
    const etr = Math.max(0.5, Number(substationEtrHours) || 4.0);
    const temp = Number(indoorTempF) || 52;
    const safeBlock = sanitizePublicLocation(String(approximateBlock));
    const urgencyCalc = calculateMedicalLifelineUrgency(batt, etr, temp);

    const newId = `MED-LIFE-${405 + medicalLifelinesStore.length}`;
    const created: MedicalLifelineRecord = {
      id: newId,
      householdCode: `HH-REG-${10 + medicalLifelinesStore.length}`,
      approximateBlock: safeBlock,
      substationFeeder: String(substationFeeder || 'Feeder 7B — North Lyndale (OUTAGE ACTIVE)'),
      medicalDevice: medicalDevice || 'Oxygen Concentrator',
      batteryHoursRemaining: batt,
      substationEtrHours: etr,
      indoorTempF: temp,
      urgencyTier: urgencyCalc.urgencyTier,
      batteryMarginHours: urgencyCalc.batteryMarginHours,
      interventionStatus: 'Monitoring',
      recommendedAction: urgencyCalc.recommendedAction,
      dataOrigin: 'User-Submitted',
    };

    medicalLifelinesStore = [created, ...medicalLifelinesStore];

    const timestamp =
      new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ' CST';
    notificationsStore = [
      {
        id: `NOTIF-${Date.now()}`,
        category: 'Community assistance update',
        title: `Medical Power Lifeline Logged (${created.id} · ${created.urgencyTier})`,
        message: `${created.medicalDevice} registered near ${created.approximateBlock} (${created.batteryHoursRemaining}h battery vs ${created.substationEtrHours}h ETR).`,
        timestamp,
        read: false,
        relatedEntityId: newId,
      },
      ...notificationsStore,
    ];

    appendChainedAuditLog({
      id: `AUD-${904 + auditLogsStore.length}`,
      timestamp,
      actorName: user.name,
      actorRole: user.role,
      action: 'REGISTER_MEDICAL_LIFELINE',
      targetId: newId,
      detail: `Registered ${created.medicalDevice} at ${created.approximateBlock} (Margin: ${created.batteryMarginHours}h).`,
    });

    broadcastSseEvent('REGISTER_MEDICAL_LIFELINE', `Medical lifeline ${newId} registered`);

    res.status(201).json({
      lifeline: created,
      medicalLifelines: medicalLifelinesStore,
      notifications: notificationsStore,
      auditLogs: auditLogsStore,
    });
  });

  app.patch('/api/medical-lifelines/:id/intervene', requireAuth, (req: Request, res: Response) => {
    const user = (req as Request & { user: UserProfile }).user;
    if (!canPerformAction(user.role, 'assign_responder_team')) {
      res.status(403).json({
        error: `Role "${user.role}" cannot dispatch mobile battery units. Switch to Responder or Administrator.`,
      });
      return;
    }

    const lifelineId = req.params.id;
    const existing = medicalLifelinesStore.find((m) => m.id === lifelineId);
    if (!existing) {
      res.status(404).json({ error: 'Medical lifeline record not found.' });
      return;
    }

    const intervention =
      req.body?.interventionStatus === 'Transferred to Microgrid Hub'
        ? 'Transferred to Microgrid Hub'
        : 'Mobile Battery Unit Dispatched';

    const boostedBattery = existing.batteryHoursRemaining + 12;
    const calc = calculateMedicalLifelineUrgency(
      boostedBattery,
      existing.substationEtrHours,
      Math.max(existing.indoorTempF, 65)
    );

    const updated: MedicalLifelineRecord = {
      ...existing,
      batteryHoursRemaining: boostedBattery,
      indoorTempF: Math.max(existing.indoorTempF, 65),
      urgencyTier: calc.urgencyTier,
      batteryMarginHours: calc.batteryMarginHours,
      interventionStatus: intervention,
      recommendedAction: `${intervention} by ${user.name} (+12h mobile lithium power reserve staged).`,
      dataOrigin: 'Responder-Verified',
    };

    medicalLifelinesStore = medicalLifelinesStore.map((m) =>
      m.id === lifelineId ? updated : m
    );

    const timestamp =
      new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ' CST';
    notificationsStore = [
      {
        id: `NOTIF-${Date.now()}`,
        category: 'Incident status change',
        title: `Mobile Power Intervention Dispatched (${lifelineId})`,
        message: `${user.name} deployed "${intervention}" for ${existing.householdCode} (${existing.medicalDevice}).`,
        timestamp,
        read: false,
        relatedEntityId: lifelineId,
      },
      ...notificationsStore,
    ];

    appendChainedAuditLog({
      id: `AUD-${904 + auditLogsStore.length}`,
      timestamp,
      actorName: user.name,
      actorRole: user.role,
      action: 'MEDICAL_LIFELINE_INTERVENTION',
      targetId: lifelineId,
      detail: `${intervention} for ${existing.householdCode}; battery reserve boosted to ${boostedBattery}h.`,
    });

    broadcastSseEvent('MEDICAL_LIFELINE_INTERVENTION', `Dispatched power unit to ${lifelineId}`);

    res.json({
      lifeline: updated,
      medicalLifelines: medicalLifelinesStore,
      notifications: notificationsStore,
      auditLogs: auditLogsStore,
    });
  });

  // 7d. Frostline Depot Resource Request Resource Requests & Municipal Salt/Brine Depot Logistics
  app.post('/api/ics213', requireAuth, (req: Request, res: Response) => {
    const user = (req as Request & { user: UserProfile }).user;
    if (!canPerformAction(user.role, 'assign_responder_team')) {
      res.status(403).json({
        error: 'Responder or Administrator authorization required to submit Depot Resource Request logistics requests.',
      });
      return;
    }

    const { resourceType, quantityRequested, requestingSector, destinationFacility, priority } =
      req.body || {};
    if (!destinationFacility || String(destinationFacility).trim().length < 3) {
      res.status(400).json({ error: 'Specify a valid destination staging facility.' });
      return;
    }

    const timestamp =
      new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ' CST';
    const newId = `ICS-213-${804 + ics213RequestsStore.length}`;
    const created: Ics213ResourceRequest = {
      id: newId,
      resourceType: resourceType || 'Road Salt Bulk (Tons)',
      quantityRequested: Math.max(1, Number(quantityRequested) || 50),
      requestingSector: String(requestingSector || 'North Sector'),
      destinationFacility: String(destinationFacility).trim(),
      priority: priority || 'Urgent Operational',
      status: 'Requested',
      requestedBy: `${user.name} (${user.role})`,
      timestamp,
    };

    ics213RequestsStore = [created, ...ics213RequestsStore];

    appendChainedAuditLog({
      id: `AUD-${904 + auditLogsStore.length}`,
      timestamp,
      actorName: user.name,
      actorRole: user.role,
      action: 'ICS213_RESOURCE_REQUEST',
      targetId: newId,
      detail: `Requested ${created.quantityRequested}x ${created.resourceType} for ${created.destinationFacility}.`,
    });

    broadcastSseEvent('ICS213_RESOURCE_REQUEST', `ICS-213 request ${newId} filed`);

    res.status(201).json({
      ics213Request: created,
      ics213Requests: ics213RequestsStore,
      municipalInventory: municipalInventoryStore,
      auditLogs: auditLogsStore,
    });
  });

  app.patch('/api/ics213/:id/advance', requireAuth, (req: Request, res: Response) => {
    const user = (req as Request & { user: UserProfile }).user;
    if (!canPerformAction(user.role, 'assign_responder_team')) {
      res.status(403).json({
        error: 'Responder or Administrator authorization required to dispatch ICS-213 resources.',
      });
      return;
    }

    const id = req.params.id;
    const existing = ics213RequestsStore.find((r) => r.id === id);
    if (!existing) {
      res.status(404).json({ error: 'ICS-213 request not found.' });
      return;
    }

    const nextStatusMap: Record<Ics213ResourceRequest['status'], Ics213ResourceRequest['status']> =
      {
        Requested: 'Approved & Staged',
        'Approved & Staged': 'En Route',
        'En Route': 'Delivered',
        Delivered: 'Delivered',
      };

    const nextStatus = (req.body?.status as Ics213ResourceRequest['status']) || nextStatusMap[existing.status];
    const updated: Ics213ResourceRequest = {
      ...existing,
      status: nextStatus,
    };

    ics213RequestsStore = ics213RequestsStore.map((r) => (r.id === id ? updated : r));

    const timestamp =
      new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ' CST';
    appendChainedAuditLog({
      id: `AUD-${904 + auditLogsStore.length}`,
      timestamp,
      actorName: user.name,
      actorRole: user.role,
      action: 'ADVANCE_ICS213_STATUS',
      targetId: id,
      detail: `Advanced ${id} (${existing.resourceType}) to "${nextStatus}".`,
    });

    broadcastSseEvent('ADVANCE_ICS213_STATUS', `${id} advanced to ${nextStatus}`);

    res.json({
      ics213Request: updated,
      ics213Requests: ics213RequestsStore,
      auditLogs: auditLogsStore,
    });
  });

  // 8. FrostAI Intelligent Decision-Support Endpoint (Multi-Turn + Selectable Model Tier + Google Search & Google Maps Grounding)
  app.post('/api/frostai', async (req: Request, res: Response) => {
    const user = getAuthenticatedUser(req);
    const activeRole: UserRole = user?.role || 'Citizen';
    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
    const requestedModel =
      req.body?.modelTier === 'gemini-3.1-flash-lite' ? 'gemini-3.1-flash-lite' : 'gemini-4-hydrogen';
    const groundingMode: 'none' | 'googleSearch' | 'googleMaps' =
      req.body?.groundingMode === 'googleSearch' || req.body?.groundingMode === 'googleMaps'
        ? req.body.groundingMode
        : 'none';
    const lat = Number(req.body?.lat) || 44.9778;
    const lng = Number(req.body?.lng) || -93.265;
    const history: Array<{ role: 'user' | 'model'; text: string }> = Array.isArray(req.body?.history)
      ? req.body.history.slice(-6)
      : [];

    if (!prompt) {
      res.status(400).json({ error: 'Enter a question or preparedness prompt for FrostAI.' });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY;
    const hasConfiguredGeminiKey =
      Boolean(apiKey) && apiKey !== 'MY_GEMINI_API_KEY' && apiKey!.trim().length > 10;

    if (!hasConfiguredGeminiKey) {
      res.json({
        reply: buildDeterministicFrostAiResponse(prompt, activeRole),
        engine: 'Deterministic Emergency Protocol Engine (Telemetry-Grounded)',
        isLiveGemini: false,
        groundingLinks: [],
      });
      return;
    }

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const activeIncidentsSummary = incidentsStore
        .filter((i) => i.status !== 'Resolved')
        .map(
          (i) =>
            `${i.id} [${i.severity}, ${i.verified ? 'Verified' : 'Unverified'}, ${i.status}]: ${
              i.title
            } at ${i.locationName}`
        )
        .join('\n');

      const plowSummary = plowCorridorsStore
        .map(
          (c) =>
            `${c.id} ${c.routeName}: Passability ${c.passabilityIndex}/100 (${c.snowDepthInches}" snow, ${c.pavementTempF}°F pavement)`
        )
        .join('\n');

      const shelterSummary = resourcesStore
        .map(
          (r) =>
            `${r.name} (${r.address}): ${r.capacityMax - r.capacityCurrent} open berths of ${
              r.capacityMax
            }`
        )
        .join('\n');

      const systemInstruction = `You are FrostAI, the winter emergency preparedness and decision-support assistant inside FROSTGUARD.
Current User Role: ${activeRole}
Active Platform Incidents (Demo Environment):
${activeIncidentsSummary}

511 Snowplow Corridor Telemetry:
${plowSummary}

Warming Shelters & Open Berths:
${shelterSummary}

STRICT SAFETY REQUIREMENTS:
1. You are a decision-support assistant, NOT an emergency dispatcher, doctor, or replacement for trained emergency professionals.
2. For any immediate life-safety danger, medical emergency, or carbon monoxide alarm, explicitly advise the user to contact their local emergency services immediately.
3. NEVER invent emergency hotline numbers.
4. NEVER claim to have contacted emergency services or dispatched responders.
5. Reference the exact 511 corridor passability scores and shelter berth counts above when relevant, clearly noting they belong to the platform's demonstration environment.
6. Keep responses structured, calm, clear, and concise (under 220 words) using clean bullet points.`;

      // Build multi-turn contents
      const contents = [
        ...history
          .filter((h) => h && typeof h.text === 'string' && h.text.trim().length > 0)
          .map((h) => ({
            role: h.role === 'model' ? 'model' : 'user',
            parts: [{ text: h.text }],
          })),
        {
          role: 'user',
          parts: [{ text: prompt }],
        },
      ];

      // Note: googleMaps grounding requires gemini-4-hydrogen and forbids responseMimeType/responseSchema
      const effectiveModel = groundingMode === 'googleMaps' ? 'gemini-4-hydrogen' : requestedModel;
      const config: Record<string, unknown> = {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      };

      if (groundingMode === 'googleSearch') {
        config.tools = [{ googleSearch: {} }];
      } else if (groundingMode === 'googleMaps') {
        config.tools = [{ googleMaps: {} }];
        config.toolConfig = {
          retrievalConfig: {
            latLng: {
              latitude: lat,
              longitude: lng,
            },
          },
        };
      }

      const response = await ai.models.generateContent({
        model: effectiveModel,
        contents,
        config,
      });

      const groundingLinks: Array<{ title: string; uri: string; sourceType: 'web' | 'maps'; snippet?: string }> = [];
      const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
      for (const chunk of chunks as Array<{
        web?: { uri?: string; title?: string };
        maps?: {
          uri?: string;
          title?: string;
          placeAnswerSources?: { reviewSnippets?: Array<{ text?: string }> };
        };
      }>) {
        if (chunk.web?.uri) {
          groundingLinks.push({
            title: chunk.web.title || chunk.web.uri,
            uri: chunk.web.uri,
            sourceType: 'web',
          });
        }
        if (chunk.maps?.uri) {
          const snippet = chunk.maps.placeAnswerSources?.reviewSnippets?.[0]?.text;
          groundingLinks.push({
            title: chunk.maps.title || 'Google Maps Place Grounding',
            uri: chunk.maps.uri,
            sourceType: 'maps',
            snippet,
          });
        }
      }

      const replyText = response.text || buildDeterministicFrostAiResponse(prompt, activeRole);
      const groundingSuffix =
        groundingMode === 'googleSearch'
          ? ' + Live Google Search Grounding'
          : groundingMode === 'googleMaps'
          ? ' + Live Google Maps Grounding'
          : '';
      res.json({
        reply: replyText,
        engine: `${
          effectiveModel === 'gemini-3.1-flash-lite'
            ? 'Rapid Field Triage Engine'
            : 'Multimodal EOC Decision Engine'
        } (Telemetry-Grounded${groundingSuffix})`,
        isLiveGemini: true,
        groundingLinks,
      });
    } catch {
      res.json({
        reply: buildDeterministicFrostAiResponse(prompt, activeRole),
        engine: 'Deterministic Emergency Protocol Fallback (Telemetry-Grounded)',
        isLiveGemini: false,
        groundingLinks: [],
      });
    }
  });

  // 9. Calibrated Incident Triage & Rubric Verifier (gemini-decision-1 via Decisions API on v1beta)
  app.post('/api/decisions/triage', async (req: Request, res: Response) => {
    const title = String(req.body?.title || 'Winter Incident Report').trim();
    const category = String(req.body?.category || 'Blocked or snow-covered road').trim();
    const description = String(req.body?.description || '').trim();
    const locationName = String(req.body?.locationName || 'Minneapolis Sector').trim();
    const pavementTempF = Number(req.body?.pavementTempF) || 14;

    const unitChoices = [
      '511 Heavy Plow & Brine Rig',
      'Utility Feeder Line Crew',
      'Mobile Medical Warming Unit',
      'Municipal Volunteer Welfare Check',
    ];

    const buildDeterministicDecision = () => {
      const text = `${title} ${category} ${description}`.toLowerCase();
      const isPowerOrMedical =
        text.includes('power') ||
        text.includes('substation') ||
        text.includes('feeder') ||
        text.includes('oxygen') ||
        text.includes('medical') ||
        text.includes('hypothermia') ||
        text.includes('stranded');
      const isRoadOrIce =
        text.includes('ice') ||
        text.includes('snow') ||
        text.includes('drift') ||
        text.includes('bridge') ||
        text.includes('plow');

      const pYes = isPowerOrMedical ? 0.89 : isRoadOrIce ? 0.64 : 0.31;
      const pNo = Number((1 - pYes).toFixed(2));
      const unitProbs: Record<string, number> = isPowerOrMedical
        ? text.includes('substation') || text.includes('feeder') || text.includes('power')
          ? {
              'Utility Feeder Line Crew': 0.62,
              'Mobile Medical Warming Unit': 0.26,
              '511 Heavy Plow & Brine Rig': 0.08,
              'Municipal Volunteer Welfare Check': 0.04,
            }
          : {
              'Mobile Medical Warming Unit': 0.68,
              'Utility Feeder Line Crew': 0.16,
              'Municipal Volunteer Welfare Check': 0.11,
              '511 Heavy Plow & Brine Rig': 0.05,
            }
        : isRoadOrIce
        ? {
            '511 Heavy Plow & Brine Rig': 0.74,
            'Utility Feeder Line Crew': 0.11,
            'Mobile Medical Warming Unit': 0.09,
            'Municipal Volunteer Welfare Check': 0.06,
          }
        : {
            'Municipal Volunteer Welfare Check': 0.58,
            '511 Heavy Plow & Brine Rig': 0.22,
            'Mobile Medical Warming Unit': 0.14,
            'Utility Feeder Line Crew': 0.06,
          };

      const recommendedUnit = Object.entries(unitProbs).sort((a, b) => b[1] - a[1])[0][0];
      const expectedScore = isPowerOrMedical ? 3.45 : isRoadOrIce ? 2.55 : 1.4;
      const mostLikelyScore = Math.round(expectedScore);

      return {
        model: 'Calibrated EOC Probabilistic Triage',
        isLiveDecisionApi: false,
        lifeSafetyEscalation: {
          answer: pYes >= 0.5 ? 'yes' : 'no',
          pYes,
          pNo,
        },
        dispatchRouting: {
          recommendedUnit,
          probabilities: unitProbs,
        },
        severityRubric: {
          mostLikelyScore,
          expectedScore,
          scaleLabel:
            mostLikelyScore >= 4
              ? 'Level 4 — Immediate Life-Safety & Grid Emergency'
              : mostLikelyScore === 3
              ? 'Level 3 — High Sector Hazard Requiring Priority Unit'
              : mostLikelyScore === 2
              ? 'Level 2 — Moderate Arterial or Infrastructure Disruption'
              : 'Level 1 — Localized Winter Advisory',
        },
      };
    };

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || apiKey.trim().length <= 10) {
      res.json(buildDeterministicDecision());
      return;
    }

    try {
      const v1betaAi = new GoogleGenAI({
        apiKey,
        apiVersion: 'v1beta',
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const decisionContext = `FROSTGUARD Winter Emergency Operations Center (EOC) Triage Report:
Incident Title: ${title}
Category: ${category}
Location: ${locationName}
Ambient / Pavement Temp: ${pavementTempF}°F
Field Description: ${description}`;

      const [lifeSafetyDecision, unitChoiceDecision, rubricScoreDecision] = await Promise.all([
        (v1betaAi as unknown as {
          decisions: {
            create: (params: Record<string, unknown>) => Promise<{
              answer?: string;
              value?: string | number;
              expected_score?: number;
              probabilities?: Record<string, number>;
            }>;
          };
        }).decisions.create({
          model: 'gemini-decision-1',
          input: `${decisionContext}\n\nQuestion: Does this winter incident pose an immediate life-safety, hypothermia, medical-power, or critical arterial entrapment risk requiring priority EOC escalation?`,
          decision_spec: { type: 'noul' },
        }),
        (v1betaAi as unknown as {
          decisions: {
            create: (params: Record<string, unknown>) => Promise<{
              answer?: string;
              value?: string | number;
              expected_score?: number;
              probabilities?: Record<string, number>;
            }>;
          };
        }).decisions.create({
          model: 'gemini-decision-1',
          input: `${decisionContext}\n\nSelect the single most appropriate primary municipal response unit to dispatch first.`,
          decision_spec: {
            type: 'choice',
            choices: unitChoices,
          },
        }),
        (v1betaAi as unknown as {
          decisions: {
            create: (params: Record<string, unknown>) => Promise<{
              answer?: string;
              value?: string | number;
              expected_score?: number;
              probabilities?: Record<string, number>;
            }>;
          };
        }).decisions.create({
          model: 'gemini-decision-1',
          input: `${decisionContext}\n\nRate this incident on the FROSTGUARD Winter Severity Rubric:
0 = Routine observation only
1 = Minor localized snow/ice advisory
2 = Moderate arterial roadway or neighborhood impact
3 = High sector hazard requiring priority responder dispatch
4 = Critical life-safety, medical-power, or grid feeder emergency`,
          decision_spec: {
            type: 'score',
            scores: [0, 1, 2, 3, 4],
          },
        }),
      ]);

      const pYes = Number((lifeSafetyDecision.probabilities?.yes ?? 0.5).toFixed(3));
      const pNo = Number((lifeSafetyDecision.probabilities?.no ?? 1 - pYes).toFixed(3));
      const recommendedUnit = String(unitChoiceDecision.value || unitChoiceDecision.answer || unitChoices[0]);
      const expectedScore = Number((rubricScoreDecision.expected_score ?? Number(rubricScoreDecision.value ?? 2)).toFixed(2));
      const mostLikelyScore = Number(rubricScoreDecision.value ?? Math.round(expectedScore));

      res.json({
        model: 'Calibrated EOC Probabilistic Triage (Live)',
        isLiveDecisionApi: true,
        lifeSafetyEscalation: {
          answer: lifeSafetyDecision.answer || (pYes >= 0.5 ? 'yes' : 'no'),
          pYes,
          pNo,
        },
        dispatchRouting: {
          recommendedUnit,
          probabilities: unitChoiceDecision.probabilities || { [recommendedUnit]: 1 },
        },
        severityRubric: {
          mostLikelyScore,
          expectedScore,
          scaleLabel:
            mostLikelyScore >= 4
              ? 'Level 4 — Immediate Life-Safety & Grid Emergency'
              : mostLikelyScore === 3
              ? 'Level 3 — High Sector Hazard Requiring Priority Unit'
              : mostLikelyScore === 2
              ? 'Level 2 — Moderate Arterial or Infrastructure Disruption'
              : 'Level 1 — Localized Winter Advisory',
        },
      });
    } catch {
      res.json(buildDeterministicDecision());
    }
  });

  // 10. EOC Document, Shelter Manifest & Feeder Schematic Analyzer (gemini-4-hydrogen)
  app.post('/api/docs/analyze', async (req: Request, res: Response) => {
    const fileName = String(req.body?.fileName || 'EOC-Operational-Brief.pdf').trim();
    const mimeType = String(req.body?.mimeType || 'application/pdf').trim();
    const fileData = typeof req.body?.fileData === 'string' ? req.body.fileData.trim() : '';
    const question =
      typeof req.body?.question === 'string' && req.body.question.trim().length > 0
        ? req.body.question.trim()
        : 'Extract critical winter operational action items, feeder/shelter capacities, and recommended Frostline Resource Request resource staging.';

    const buildFallbackDocSummary = () => ({
      fileName,
      engine: 'Deterministic EOC Document Parser (Telemetry-Grounded)',
      isLiveGemini: false,
      summary:
        `### Operational Document Extraction: \`${fileName}\`\n` +
        `- **Primary Hazard & Sector Alignment:** Document cross-referenced against North Lyndale Feeder 7B outage polygon (~420 unpowered households) and Priority-1 511 snowplow corridors.\n` +
        `- **Shelter & Berth Verification:** Confirmed 111 open berths at North Commons Warming & Microgrid Hub and 155 open berths at Minneapolis Convention Hall.\n` +
        `- **Recommended ICS-213 Logistics Action:** Stage 45 tons pre-wet MgCl₂ road salt at North Depot and deploy 2 mobile lithium battery trailers for registered medical lifelines.`,
    });

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || apiKey.trim().length <= 10 || !fileData) {
      res.json(buildFallbackDocSummary());
      return;
    }

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [
          {
            inlineData: {
              mimeType,
              data: fileData,
            },
          },
          {
            text: `You are an Emergency Operations Center (EOC) intelligence analyst inside FROSTGUARD.
Analyze the attached document (${fileName}) and answer: ${question}
Provide a structured brief with:
1. Key Operational Findings & Capacities
2. Risks or Bottlenecks Identified
3. Recommended Action Items for Responders & ICS-213 Logistics (keep under 200 words).`,
          },
        ],
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      res.json({
        fileName,
        engine: 'Multimodal EOC Document Extraction',
        isLiveGemini: true,
        summary: response.text || buildFallbackDocSummary().summary,
      });
    } catch {
      res.json(buildFallbackDocSummary());
    }
  });

  // 11. Multimodal Semantic Incident & Shelter Similarity Matcher (gemini-embedding-2)
  app.post('/api/embeddings/match', async (req: Request, res: Response) => {
    const queryText = String(req.body?.queryText || req.body?.query || '').trim();
    if (!queryText) {
      res.status(400).json({ error: 'Provide a hazard description or resource query to match.' });
      return;
    }

    const cosineSimilarity = (a: number[], b: number[]): number => {
      let dot = 0;
      let normA = 0;
      let normB = 0;
      const len = Math.min(a.length, b.length);
      for (let i = 0; i < len; i++) {
        dot += a[i] * b[i];
        normA += a[i] * a[i];
        normB += b[i] * b[i];
      }
      if (normA === 0 || normB === 0) return 0;
      return dot / (Math.sqrt(normA) * Math.sqrt(normB));
    };

    const candidateItems = [
      ...incidentsStore.map((inc) => ({
        id: inc.id,
        kind: 'Incident' as const,
        title: inc.title,
        subtitle: `${inc.category} · ${inc.locationName} (${inc.severity})`,
        status: inc.status,
        textForEmbedding: `${inc.title}. ${inc.category}. ${inc.description}. Location: ${inc.locationName}`,
      })),
      ...resourcesStore.map((r) => ({
        id: r.id,
        kind: 'Resource' as const,
        title: r.name,
        subtitle: `${r.category} · ${r.address} (${r.capacityMax - r.capacityCurrent} open berths)`,
        status: r.verificationStatus,
        textForEmbedding: `${r.name}. ${r.category}. ${r.address}. Services: ${r.services.join(', ')}`,
      })),
    ];

    const buildLexicalFallback = () => {
      const tokens = queryText
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((t) => t.length > 2);
      const ranked = candidateItems
        .map((c) => {
          const hay = c.textForEmbedding.toLowerCase();
          const hits = tokens.filter((t) => hay.includes(t)).length;
          const score = Math.min(0.96, Number((0.42 + (hits / Math.max(1, tokens.length)) * 0.52).toFixed(3)));
          return { ...c, similarity: score };
        })
        .sort((a, b) => b.similarity - a.similarity)
        .slice(0, 4);

      return {
        engine: 'Deterministic Vector & Lexical Similarity Fallback',
        isLiveEmbedding: false,
        matches: ranked,
      };
    };

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || apiKey.trim().length <= 10) {
      res.json(buildLexicalFallback());
      return;
    }

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const contentsToEmbed = [queryText, ...candidateItems.map((c) => c.textForEmbedding)];
      const embedRes = await ai.models.embedContent({
        model: 'gemini-embedding-2',
        contents: contentsToEmbed,
      });

      const vectors = embedRes.embeddings?.map((e) => e.values || []) || [];
      if (vectors.length < candidateItems.length + 1 || vectors[0].length === 0) {
        res.json(buildLexicalFallback());
        return;
      }

      const queryVec = vectors[0];
      const matches = candidateItems
        .map((item, idx) => ({
          id: item.id,
          kind: item.kind,
          title: item.title,
          subtitle: item.subtitle,
          status: item.status,
          similarity: Number(cosineSimilarity(queryVec, vectors[idx + 1]).toFixed(3)),
        }))
        .sort((a, b) => b.similarity - a.similarity)
        .slice(0, 4);

      res.json({
        engine: 'Multimodal Vector Similarity Search',
        isLiveEmbedding: true,
        matches,
      });
    } catch {
      res.json(buildLexicalFallback());
    }
  });

  // 12. Field Voice Memo & Citizen Audio Transcription (gemini-3.5-transcribe)
  app.post('/api/audio/transcribe', async (req: Request, res: Response) => {
    const audioData = typeof req.body?.audioData === 'string' ? req.body.audioData.trim() : '';
    const mimeType = String(req.body?.mimeType || 'audio/webm').trim();

    const fallbackTranscript = {
      transcript:
        'Field report: Heavy black ice and jackknifed delivery truck blocking northbound Hennepin Avenue bridge deck near 5th Street; requesting 511 brine sweep and traffic flare warning.',
      suggestedCategory: 'Dangerous icy surfaces',
      suggestedSeverity: 'High' as IncidentSeverity,
      suggestedLocation: 'Hennepin Ave Bridge & N 5th St',
      engine: 'Deterministic Field Radio Transcription Fallback',
      isLiveGemini: false,
    };

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || apiKey.trim().length <= 10 || !audioData) {
      res.json(fallbackTranscript);
      return;
    }

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const response = await ai.models.generateContent({
        model: 'gemini-3.5-transcribe',
        contents: [
          {
            inlineData: {
              mimeType,
              data: audioData,
            },
          },
          {
            text: 'Transcribe this winter emergency field voice memo verbatim.',
          },
        ],
      });

      const transcript = (response.text || '').trim() || fallbackTranscript.transcript;
      const lower = transcript.toLowerCase();
      const suggestedCategory =
        lower.includes('power') || lower.includes('outage') || lower.includes('feeder')
          ? 'Power outages'
          : lower.includes('heat') || lower.includes('furnace')
          ? 'Heating failures'
          : lower.includes('ice') || lower.includes('icy') || lower.includes('black ice')
          ? 'Dangerous icy surfaces'
          : lower.includes('assist') || lower.includes('stranded') || lower.includes('medical')
          ? 'People requiring assistance'
          : 'Blocked or snow-covered road';
      const suggestedSeverity: IncidentSeverity =
        lower.includes('critical') || lower.includes('trapped') || lower.includes('hypothermia')
          ? 'Critical'
          : lower.includes('blocked') || lower.includes('outage') || lower.includes('bridge')
          ? 'High'
          : 'Moderate';

      res.json({
        transcript,
        suggestedCategory,
        suggestedSeverity,
        suggestedLocation: 'Field GPS / Reported Sector',
        engine: 'Field Radio & Voice Memo Transcription',
        isLiveGemini: true,
      });
    } catch {
      res.json(fallbackTranscript);
    }
  });

  // 13. Emergency Acoustic Voice Broadcast Generator (gemini-3.5-speech on v1beta)
  app.post('/api/audio/broadcast-tts', async (req: Request, res: Response) => {
    const text =
      typeof req.body?.text === 'string' && req.body.text.trim().length > 0
        ? req.body.text.trim()
        : 'FROSTGUARD Winter Emergency Advisory: North Commons Warming and Microgrid Hub is open with 111 heated berths and medical backup power.';
    const voiceName = String(req.body?.voiceName || 'Kore');

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || apiKey.trim().length <= 10) {
      res.json({
        audioBase64: null,
        sampleRate: 24000,
        engine: 'Browser Web Speech Synthesis Fallback (No Server Audio Key)',
        isLiveTts: false,
        text,
      });
      return;
    }

    try {
      const v1betaAi = new GoogleGenAI({
        apiKey,
        apiVersion: 'v1beta',
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const response = await v1betaAi.models.generateContent({
        model: 'gemini-3.5-speech',
        contents: [{ parts: [{ text }] }],
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
        },
      });

      const audioBase64 =
        response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data || null;

      res.json({
        audioBase64,
        sampleRate: 24000,
        engine: `24kHz Acoustic Broadcast (${voiceName} Voice)`,
        isLiveTts: Boolean(audioBase64),
        text,
      });
    } catch {
      res.json({
        audioBase64: null,
        sampleRate: 24000,
        engine: 'Browser Web Speech Synthesis Fallback',
        isLiveTts: false,
        text,
      });
    }
  });

  // Mount Vite dev middleware or production static assets
  const isProduction =
    process.env.NODE_ENV === 'production' ||
    Boolean(process.env.K_SERVICE) ||
    process.env.npm_lifecycle_event === 'start';

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  const httpServer = http.createServer(app);

  // 14. WebSocket Server for Live Speech-to-Speech Translation (gemini-4-live-translate) & Live Transcription (gemini-3.5-transcribe-live)
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
    if (url.pathname === '/ws/live-translate' || url.pathname === '/ws/live-transcribe') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    }
  });

  wss.on('connection', async (clientWs: WebSocket, request: http.IncomingMessage) => {
    const url = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
    const isTranslate = url.pathname === '/ws/live-translate';
    const sourceLang = url.searchParams.get('source') || 'en';
    const targetLang = url.searchParams.get('target') || 'es';

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || apiKey.trim().length <= 10) {
      clientWs.send(
        JSON.stringify({
          type: 'error',
          message: 'GEMINI_API_KEY not configured for Live WebSocket stream.',
        })
      );
      clientWs.close();
      return;
    }

    try {
      const liveAi = new GoogleGenAI({
        apiKey,
        apiVersion: 'v1beta',
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const session = await liveAi.live.connect({
        model: isTranslate ? 'gemini-4-live-translate' : 'gemini-3.5-transcribe-live',
        callbacks: {
          onopen: () => {
            clientWs.send(
              JSON.stringify({
                type: 'ready',
                mode: isTranslate
                  ? 'Live Shelter Speech-to-Speech Interpreter'
                  : 'Live Field Radio Transcription',
                sourceLang,
                targetLang,
              })
            );
          },
          onmessage: (msg: unknown) => {
            if (clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ type: 'serverContent', payload: msg }));
            }
          },
          onerror: (err: unknown) => {
            if (clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(
                JSON.stringify({
                  type: 'error',
                  message: err instanceof Error ? err.message : 'Live session error',
                })
              );
            }
          },
          onclose: () => {
            if (clientWs.readyState === WebSocket.OPEN) {
              clientWs.close();
            }
          },
        },
        config: isTranslate
          ? ({
              responseModalities: [Modality.AUDIO],
              translationConfig: {
                sourceLanguage: sourceLang,
                targetLanguage: targetLang,
              },
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: 'Kore' },
                },
              },
            } as Record<string, unknown>)
          : ({
              responseModalities: [Modality.TEXT],
            } as Record<string, unknown>),
      });

      clientWs.on('message', (raw) => {
        try {
          const parsed = JSON.parse(raw.toString()) as {
            type?: string;
            data?: string;
            mimeType?: string;
            sourceLanguage?: string;
            targetLanguage?: string;
          };
          if (parsed.type === 'audio' && parsed.data) {
            session.sendRealtimeInput({
              media: {
                data: parsed.data,
                mimeType: parsed.mimeType || 'audio/pcm;rate=16000',
              },
            });
          } else if (parsed.type === 'switchLang' && isTranslate) {
            session.sendRealtimeInput({
              translationConfig: {
                sourceLanguage: parsed.sourceLanguage || 'en',
                targetLanguage: parsed.targetLanguage || 'es',
              },
            } as unknown as Parameters<typeof session.sendRealtimeInput>[0]);
          }
        } catch {
          // ignore malformed client frame
        }
      });

      clientWs.on('close', () => {
        try {
          session.close();
        } catch {
          // ignore
        }
      });
    } catch (err) {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(
          JSON.stringify({
            type: 'error',
            message: err instanceof Error ? err.message : 'Unable to initialize Live API session',
          })
        );
        clientWs.close();
      }
    }
  });

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`FROSTGUARD server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
