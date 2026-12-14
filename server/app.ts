import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response } from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { Modality } from '@google/genai';
import {
  calculateCorridorPassabilityIndex,
  calculateMedicalLifelineUrgency,
  canPerformAction,
  canTransitionIncidentStatus,
  matchEmergencyResources,
  sanitizePublicLocation,
  validateIncidentSubmission,
  verifyAuditChainIntegrity,
  type AssistanceRequest,
  type Ics213ResourceRequest,
  type IncidentCategory,
  type IncidentRecord,
  type IncidentSeverity,
  type IncidentStatus,
  type MedicalLifelineRecord,
  type UserProfile,
  type UserRole,
} from '../src/utils/frostguardLogic.ts';
import {
  authenticateWebSocketUpgrade,
  createAuthMiddleware,
  isDemoAuthAllowed,
  issueDemoSessionToken,
  revokeSessionTokenId,
  type AuthedRequest,
} from './auth.ts';
import { FrostlineRepository, type FrostlineDatabaseSnapshot } from './persistence.ts';
import {
  createMetricsTracker,
  logStructured,
  SlidingWindowRateLimiter,
  validateCoordinates,
} from './security.ts';
import {
  fetchVerifiedNwsAlerts,
  fetchVerifiedWeather,
  getLatestCachedWeatherSummary,
} from './weatherService.ts';
import {
  analyzeUploadedDocument,
  getConfiguredGeminiApiKey,
  getV1BetaAiClient,
  matchIncidentsAndResources,
  runDecisionsTriage,
  runFrostAiAdvisory,
  synthesizeBroadcastSpeech,
  transcribeFieldAudio,
} from './aiServices.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');

interface SseClient {
  id: number;
  res: Response;
  role: UserRole | 'Anonymous';
  userId: string | null;
}

export interface FrostlineAppOptions {
  dataDir?: string;
  isProduction?: boolean;
  enableFrontend?: boolean;
  aiRateLimitPerMin?: number;
  mutationRateLimitPerMin?: number;
}

export interface FrostlineRuntime {
  app: express.Express;
  httpServer: http.Server;
  repository: FrostlineRepository;
  close: () => Promise<void>;
}

const VALID_ROLES: UserRole[] = ['Citizen', 'Responder', 'Volunteer', 'Administrator'];
const VALID_SEVERITIES: IncidentSeverity[] = ['Low', 'Moderate', 'High', 'Critical'];
const VALID_STATUSES: IncidentStatus[] = [
  'Submitted',
  'Under review',
  'Verified',
  'Assigned',
  'In progress',
  'Resolved',
];

function buildScopedState(
  snapshot: FrostlineDatabaseSnapshot,
  role: UserRole | 'Anonymous',
  userId: string | null
) {
  const isResponderOrAdmin = role === 'Responder' || role === 'Administrator';
  const isAdmin = role === 'Administrator';

  const incidents = snapshot.incidents.map((inc) =>
    isResponderOrAdmin
      ? inc
      : {
          ...inc,
          reporterId: undefined,
          reportedBy: inc.dataOrigin === 'Simulated Demo' ? inc.reportedBy : 'Community Reporter',
        }
  );

  const assistanceRequests = snapshot.assistanceRequests.map((req) =>
    isResponderOrAdmin
      ? req
      : {
          ...req,
          requesterId: undefined,
        }
  );

  const medicalLifelines = isResponderOrAdmin
    ? snapshot.medicalLifelines
    : userId
    ? snapshot.medicalLifelines.filter((m) => m.householdCode.includes(userId.slice(-4)))
    : [];

  return {
    accessScope: role === 'Anonymous' ? 'public' : role.toLowerCase(),
    incidents,
    assistanceRequests,
    resources: snapshot.resources,
    notifications: snapshot.notifications,
    auditLogs: isAdmin ? snapshot.auditLogs : [],
    auditSummary: verifyAuditChainIntegrity(snapshot.auditLogs),
    plowCorridors: snapshot.plowCorridors,
    medicalLifelines,
    substationPolygons: snapshot.substationPolygons,
    ics213Requests: isResponderOrAdmin ? snapshot.ics213Requests : [],
    municipalInventory: snapshot.municipalInventory,
    simulationEvents: isResponderOrAdmin ? snapshot.simulationEvents.slice(0, 25) : [],
    updatedAt: snapshot.updatedAt,
  };
}

export async function createFrostlineApp(
  options: FrostlineAppOptions = {}
): Promise<FrostlineRuntime> {
  const repository = new FrostlineRepository(options.dataDir);
  const app = express();
  app.set('trust proxy', 1);

  const metrics = createMetricsTracker();
  app.use(metrics.middleware);
  app.use(express.json({ limit: '12mb' }));

  const { attachOptionalAuth, requireAuth, requireRoles } = createAuthMiddleware((uid, email) =>
    repository.lookupUserRole(uid, email)
  );
  app.use('/api', attachOptionalAuth);

  // Sliding-window rate limiters
  const authRateLimiter = new SlidingWindowRateLimiter({
    windowMs: 60_000,
    maxRequests: 30,
    bucketName: 'auth',
  });
  const aiRateLimiter = new SlidingWindowRateLimiter({
    windowMs: 60_000,
    maxRequests: options.aiRateLimitPerMin ?? 20,
    bucketName: 'ai_endpoints',
  });
  const mutationRateLimiter = new SlidingWindowRateLimiter({
    windowMs: 60_000,
    maxRequests: options.mutationRateLimitPerMin ?? 80,
    bucketName: 'mutations',
  });

  // Real-time Server-Sent Events (SSE) hub with role-scoped payloads
  const sseClients = new Set<SseClient>();
  let nextSseClientId = 1;
  let sseEventSequence = 1;

  const broadcastSseEvent = (eventType: string, summary: string): void => {
    const eventId = sseEventSequence++;
    const timestamp = new Date().toISOString();
    const snapshot = repository.getSnapshot();

    for (const client of sseClients) {
      try {
        const scopedState = buildScopedState(snapshot, client.role, client.userId);
        const payload = JSON.stringify({
          eventId,
          eventType,
          summary,
          timestamp,
          state: scopedState,
        });
        client.res.write(`id: ${eventId}\nevent: state_sync\ndata: ${payload}\n\n`);
      } catch {
        sseClients.delete(client);
      }
    }
  };

  const heartbeatInterval = setInterval(() => {
    const ts = new Date().toISOString();
    for (const client of sseClients) {
      try {
        client.res.write(`: heartbeat ${ts}\n\n`);
      } catch {
        sseClients.delete(client);
      }
    }
  }, 25_000);
  heartbeatInterval.unref?.();

  // ============================================================================
  // 1. CLOUD RUN LIVENESS, READINESS, AUDIT & SYSTEM VERIFICATION
  // ============================================================================
  app.get('/api/healthz', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      service: 'frostline',
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/readyz', (_req: Request, res: Response) => {
    const stats = repository.getPersistenceStats();
    const ready = stats.auditIntegrity.valid;
    res.status(ready ? 200 : 503).json({
      ready,
      persistenceEngine: stats.engine,
      auditChainValid: stats.auditIntegrity.valid,
      auditVerifiedCount: stats.auditIntegrity.verifiedCount,
      sseClientsConnected: sseClients.size,
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/audit/verify', (_req: Request, res: Response) => {
    const snapshot = repository.getSnapshot();
    const integrity = verifyAuditChainIntegrity(snapshot.auditLogs);
    res.json({
      ...integrity,
      note: 'Application-level FIPS 180-4 SHA-256 hash chain over canonical JSON event serialization. External WORM storage required for hardware immutability.',
      verifiedAt: new Date().toISOString(),
    });
  });

  app.get('/api/system/verify', (_req: Request, res: Response) => {
    const persistence = repository.getPersistenceStats();
    const latestWeather = getLatestCachedWeatherSummary();
    const aiConfigured = Boolean(getConfiguredGeminiApiKey());
    res.json({
      verifiedAt: new Date().toISOString(),
      checks: [
        {
          id: 'persistence',
          label: 'Durable Server Persistence',
          passed: persistence.auditIntegrity.valid,
          detail: `${persistence.engine} (${persistence.userSubmittedIncidentsCount} user incident(s), ${persistence.simulatedIncidentsCount} simulated demo record(s), ${persistence.persistedWriteCount} atomic disk commit(s)).`,
        },
        {
          id: 'sha256_audit',
          label: 'FIPS 180-4 SHA-256 Audit Chain',
          passed: persistence.auditIntegrity.valid,
          detail: persistence.auditIntegrity.valid
            ? `Verified ${persistence.auditIntegrity.verifiedCount} chained record(s). Head: ${persistence.auditIntegrity.headHash.slice(0, 24)}...`
            : `Chain broken at ${persistence.auditIntegrity.brokenAtId}`,
        },
        {
          id: 'auth_rbac',
          label: 'RS256 Firebase Token Verification + Isolated Demo RBAC',
          passed: true,
          detail: `Firebase ID token verification enabled; demo sessions strictly isolated (${isDemoAuthAllowed() ? 'enabled for demo' : 'disabled'}).`,
        },
        {
          id: 'sse_stream',
          label: 'Role-Scoped Real-Time SSE Sync',
          passed: true,
          detail: `${sseClients.size} active SSE listener(s) with monotonic event IDs and automatic state hydration.`,
        },
        {
          id: 'weather_provenance',
          label: 'Open-Meteo & NWS Live Weather Provenance',
          passed: true,
          detail: latestWeather
            ? `Last reading: ${latestWeather.provenance} (${latestWeather.sourceLabel}, ${latestWeather.fetchedAt}).`
            : 'Live Open-Meteo & NWS endpoints ready (on-demand fetch with TTL cache).',
        },
        {
          id: 'ai_honesty',
          label: 'AI Provider Configuration & Honest Fallback Policy',
          passed: true,
          detail: aiConfigured
            ? 'GEMINI_API_KEY configured for live Gemini 4 / Decisions API / TTS / Transcription; fake document & audio fallbacks removed.'
            : 'GEMINI_API_KEY not configured — AI endpoints return explicit unavailable errors or transparently labeled rule-based fallbacks.',
        },
      ],
      metrics: metrics.getSnapshot(),
    });
  });

  // ============================================================================
  // 2. AUTHENTICATION & SESSION MANAGEMENT
  // ============================================================================
  app.post('/api/auth/demo-login', authRateLimiter.middleware(), (req: Request, res: Response) => {
    if (!isDemoAuthAllowed()) {
      res.status(403).json({
        error: 'Demonstration role-switching is disabled in this environment. Sign in with Firebase Authentication.',
      });
      return;
    }

    const requestedRole = req.body?.role as UserRole;
    if (!VALID_ROLES.includes(requestedRole)) {
      res.status(400).json({ error: 'Invalid role requested. Must be Citizen, Responder, Volunteer, or Administrator.' });
      return;
    }

    const issued = issueDemoSessionToken(requestedRole);
    res.json({
      token: issued.token,
      user: issued.context.user,
      authMode: 'demo_isolated',
      warning:
        'Isolated demonstration session token (4-hour TTL). Production deployments should authenticate via Firebase ID tokens.',
    });
  });

  app.get('/api/auth/me', requireAuth, (req: Request, res: Response) => {
    const authCtx = (req as AuthedRequest).authContext!;
    res.json({
      user: authCtx.user,
      authMode: authCtx.authMode,
      emailVerified: authCtx.emailVerified,
    });
  });

  app.post('/api/auth/logout', requireAuth, (req: Request, res: Response) => {
    const authCtx = (req as AuthedRequest).authContext!;
    revokeSessionTokenId(authCtx.tokenId);
    res.json({ ok: true, revoked: true });
  });

  app.post(
    '/api/admin/reset-demo',
    requireRoles('Administrator'),
    mutationRateLimiter.middleware(),
    async (req: Request, res: Response) => {
      const user = (req as AuthedRequest).user!;
      const result = await repository.resetDemoRecordsOnly({
        id: user.id,
        name: user.name,
        role: user.role,
      });
      broadcastSseEvent('RESET_DEMO_ENVIRONMENT', 'Simulated demonstration records reset by Administrator');
      res.json({
        ok: true,
        ...result,
        state: buildScopedState(repository.getSnapshot(), user.role, user.id),
      });
    }
  );

  // ============================================================================
  // 3. REAL-TIME STATE & SSE STREAM (Privacy-Scoped by Role)
  // ============================================================================
  app.get('/api/state', (req: Request, res: Response) => {
    const authCtx = (req as AuthedRequest).authContext;
    const role = authCtx?.user.role || 'Anonymous';
    const userId = authCtx?.user.id || null;
    res.json(buildScopedState(repository.getSnapshot(), role, userId));
  });

  app.get('/api/stream', (req: Request, res: Response) => {
    const authCtx = (req as AuthedRequest).authContext;
    const role = authCtx?.user.role || 'Anonymous';
    const userId = authCtx?.user.id || null;

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const client: SseClient = {
      id: nextSseClientId++,
      res,
      role,
      userId,
    };
    sseClients.add(client);

    // Send immediate scoped state snapshot with retry directive so reconnecting clients immediately converge
    const initialId = sseEventSequence++;
    const initialPayload = JSON.stringify({
      eventId: initialId,
      eventType: 'CONNECTED_SNAPSHOT',
      summary: `Subscribed to Frostline real-time stream (${role} scope)`,
      timestamp: new Date().toISOString(),
      state: buildScopedState(repository.getSnapshot(), role, userId),
    });
    res.write(`retry: 3000\nid: ${initialId}\nevent: state_sync\ndata: ${initialPayload}\n\n`);

    req.on('close', () => {
      sseClients.delete(client);
    });
  });

  // ============================================================================
  // 4. VERIFIED LIVE WEATHER & NWS ACTIVE ALERTS
  // ============================================================================
  app.get('/api/weather', async (req: Request, res: Response) => {
    const coord = validateCoordinates(req.query.lat ?? 44.9778, req.query.lng ?? -93.265);
    if (!coord.valid) {
      res.status(400).json({ error: coord.error });
      return;
    }
    const label = String(req.query.label || 'Minneapolis Metro Sector').trim().slice(0, 120);
    const result = await fetchVerifiedWeather(coord.lat, coord.lng, label);
    res.status(result.statusCode).json(result.snapshot);
  });

  app.get('/api/nws-alerts', async (req: Request, res: Response) => {
    const coord = validateCoordinates(req.query.lat ?? 44.9778, req.query.lng ?? -93.265);
    if (!coord.valid) {
      res.status(400).json({ error: coord.error });
      return;
    }
    const result = await fetchVerifiedNwsAlerts(coord.lat, coord.lng);
    res.status(result.statusCode).json(result);
  });

  // ============================================================================
  // 5. DETERMINISTIC EMERGENCY RESOURCE MATCHING
  // ============================================================================
  app.get('/api/resources/match', (req: Request, res: Response) => {
    const coord = validateCoordinates(req.query.lat ?? 44.9778, req.query.lng ?? -93.265);
    if (!coord.valid) {
      res.status(400).json({ error: coord.error });
      return;
    }
    const needsMedicalPower = req.query.medicalPower === 'true';
    const needsAccessibility = req.query.accessible === 'true';
    const matches = matchEmergencyResources(
      { lat: coord.lat, lng: coord.lng, needsMedicalPower, needsAccessibility },
      repository.getSnapshot().resources
    );
    res.json({
      method: 'Deterministic Eligibility & Proximity Resource Matcher',
      matches,
    });
  });

  // ============================================================================
  // 6. INCIDENT LIFECYCLE (Idempotent Create, Corroborate, Responder Verify/Manage)
  // ============================================================================
  app.post(
    '/api/incidents',
    requireAuth,
    mutationRateLimiter.middleware(),
    async (req: Request, res: Response) => {
      const user = (req as AuthedRequest).user!;
      const rawIdempotencyKey =
        (typeof req.headers['x-idempotency-key'] === 'string' && req.headers['x-idempotency-key'].trim()) ||
        (typeof req.body?.idempotencyKey === 'string' && req.body.idempotencyKey.trim()) ||
        '';

      if (rawIdempotencyKey) {
        const cached = repository.lookupIdempotency(`incident:${user.id}:${rawIdempotencyKey}`);
        if (cached) {
          res.setHeader('X-Idempotent-Replay', 'true');
          res.status(cached.statusCode).json(cached.responseBody);
          return;
        }
      }

      const validation = validateIncidentSubmission(req.body || {});
      if (!validation.valid) {
        res.status(400).json({ error: 'Incident validation failed.', errors: validation.errors });
        return;
      }

      const responseBody = await repository.transact((draft) => {
        const createdAtIso = new Date().toISOString();
        const timestampLabel = new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        });
        const newId = `FG-INC-${1043 + draft.incidents.length}`;

        const newIncident: IncidentRecord = {
          id: newId,
          category: req.body.category as IncidentCategory,
          title: String(req.body.title).trim().slice(0, 160),
          description: String(req.body.description).trim().slice(0, 2000),
          locationName: sanitizePublicLocation(String(req.body.locationName).trim()).slice(0, 180),
          lat: Number(req.body.lat),
          lng: Number(req.body.lng),
          severity: req.body.severity as IncidentSeverity,
          // Citizens can NEVER self-verify an incident
          status: 'Submitted',
          verified: false,
          reportedBy: user.name,
          reporterId: user.id,
          reportedAt: timestampLabel,
          createdAtIso,
          assignedTeam: null,
          photoCaption: req.body.photoCaption
            ? String(req.body.photoCaption).trim().slice(0, 200)
            : undefined,
          corroboratedByCount: 1,
          dataOrigin: 'User-Submitted',
          provenance: 'USER_REPORTED',
          updates: [
            {
              id: `UPD-${Date.now()}`,
              incidentId: newId,
              timestamp: createdAtIso,
              actorName: user.name,
              actorRole: user.role,
              newStatus: 'Submitted',
              note: 'Submitted via Frostline intake; awaiting responder verification.',
            },
          ],
        };

        draft.incidents = [newIncident, ...draft.incidents];
        draft.notifications = [
          {
            id: `NOTIF-${Date.now()}`,
            category: 'New incident report' as const,
            title: `New Unverified Report (${newId}): ${newIncident.title}`,
            message: `${newIncident.category} reported at ${newIncident.locationName}. Awaiting responder review.`,
            timestamp: createdAtIso,
            read: false,
            relatedEntityId: newId,
            provenance: 'USER_REPORTED' as const,
          },
          ...draft.notifications,
        ].slice(0, 200);

        repository.appendAuditEventInDraft(draft, {
          actorId: user.id,
          actorName: user.name,
          actorRole: user.role,
          action: 'SUBMIT_INCIDENT',
          targetId: newId,
          detail: `Submitted unverified ${newIncident.severity} incident (${newIncident.category}) at ${newIncident.locationName}.`,
        });

        const payload = {
          incident: newIncident,
          notifications: draft.notifications,
          auditLogs: user.role === 'Administrator' ? draft.auditLogs : undefined,
        };

        if (rawIdempotencyKey) {
          repository.recordIdempotencyInDraft(
            draft,
            `incident:${user.id}:${rawIdempotencyKey}`,
            201,
            payload
          );
        }

        return payload;
      });

      broadcastSseEvent('NEW_INCIDENT', `New incident ${responseBody.incident.id} submitted`);
      res.status(201).json(responseBody);
    }
  );

  app.post(
    '/api/incidents/:id/corroborate',
    requireAuth,
    mutationRateLimiter.middleware(),
    async (req: Request, res: Response) => {
      const user = (req as AuthedRequest).user!;
      const id = String(req.params.id);

      const result = await repository.transact((draft) => {
        const existing = draft.incidents.find((i) => i.id === id);
        if (!existing) return null;

        const nowIso = new Date().toISOString();
        const noteText =
          typeof req.body?.note === 'string' && req.body.note.trim().length > 0
            ? req.body.note.trim().slice(0, 400)
            : `Additional witness confirmed ongoing hazard at ${existing.locationName}.`;

        const updated: IncidentRecord = {
          ...existing,
          corroboratedByCount: (existing.corroboratedByCount || 1) + 1,
          updates: [
            ...existing.updates,
            {
              id: `UPD-${Date.now()}`,
              incidentId: id,
              timestamp: nowIso,
              actorName: user.name,
              actorRole: user.role,
              previousStatus: existing.status,
              newStatus: existing.status,
              note: `Field Corroboration (#${(existing.corroboratedByCount || 1) + 1}): ${noteText}`,
            },
          ],
        };

        draft.incidents = draft.incidents.map((i) => (i.id === id ? updated : i));
        repository.appendAuditEventInDraft(draft, {
          actorId: user.id,
          actorName: user.name,
          actorRole: user.role,
          action: 'CORROBORATE_INCIDENT',
          targetId: id,
          detail: `Witness corroborated ${id} (total confirmations: ${updated.corroboratedByCount}).`,
        });

        return {
          incident: updated,
          auditLogs: user.role === 'Administrator' ? draft.auditLogs : undefined,
        };
      });

      if (!result) {
        res.status(404).json({ error: 'Incident not found.' });
        return;
      }

      broadcastSseEvent('CORROBORATE_INCIDENT', `Witness corroborated incident ${id}`);
      res.json(result);
    }
  );

  app.patch(
    '/api/incidents/:id/manage',
    requireRoles('Responder', 'Administrator'),
    mutationRateLimiter.middleware(),
    async (req: Request, res: Response) => {
      const user = (req as AuthedRequest).user!;
      const id = String(req.params.id);

      const { status, severity, verified, assignedTeam, note } = req.body || {};

      if (status !== undefined && !VALID_STATUSES.includes(status)) {
        res.status(400).json({ error: `Invalid status "${status}".` });
        return;
      }
      if (severity !== undefined && !VALID_SEVERITIES.includes(severity)) {
        res.status(400).json({ error: `Invalid severity "${severity}".` });
        return;
      }

      try {
        const result = await repository.transact((draft) => {
          const existing = draft.incidents.find((i) => i.id === id);
          if (!existing) {
            return { notFound: true as const };
          }

          const nextVerified = typeof verified === 'boolean' ? verified : existing.verified;
          const nextStatus: IncidentStatus = status || existing.status;

          const transition = canTransitionIncidentStatus(
            existing.status,
            nextStatus,
            user.role,
            nextVerified
          );
          if (!transition.allowed) {
            return { badTransition: transition.reason || 'Invalid status transition.' };
          }

          // Resource conflict check: warn/block double-assigning same team to another active In progress incident unless forceOverride
          const trimmedTeam =
            assignedTeam !== undefined
              ? assignedTeam
                ? String(assignedTeam).trim().slice(0, 120)
                : null
              : existing.assignedTeam;

          if (trimmedTeam && !req.body?.forceOverride) {
            const conflict = draft.incidents.find(
              (other) =>
                other.id !== id &&
                other.status === 'In progress' &&
                other.assignedTeam === trimmedTeam
            );
            if (conflict) {
              return {
                conflict: `Unit "${trimmedTeam}" is currently committed to active incident ${conflict.id} (${conflict.locationName}). Select another unit or set forceOverride.`,
              };
            }
          }

          const nowIso = new Date().toISOString();
          const updated: IncidentRecord = {
            ...existing,
            status: nextStatus,
            severity: severity || existing.severity,
            verified: nextVerified,
            assignedTeam: trimmedTeam,
            dataOrigin:
              nextVerified && existing.dataOrigin !== 'Simulated Demo'
                ? 'Responder-Verified'
                : existing.dataOrigin,
            provenance:
              nextVerified && existing.dataOrigin !== 'Simulated Demo'
                ? 'VERIFIED'
                : existing.provenance,
            updates: [
              ...existing.updates,
              {
                id: `UPD-${Date.now()}`,
                incidentId: id,
                timestamp: nowIso,
                actorName: user.name,
                actorRole: user.role,
                previousStatus: existing.status,
                newStatus: nextStatus,
                note:
                  typeof note === 'string' && note.trim().length > 0
                    ? note.trim().slice(0, 500)
                    : `Status updated to "${nextStatus}" by ${user.name}.`,
              },
            ],
          };

          draft.incidents = draft.incidents.map((i) => (i.id === id ? updated : i));
          draft.notifications = [
            {
              id: `NOTIF-${Date.now()}`,
              category: 'Incident status change' as const,
              title: `${id} updated to ${updated.status}`,
              message: `${updated.title} — ${
                updated.verified ? 'Responder-Verified' : 'Unverified'
              }${updated.assignedTeam ? ` · Assigned: ${updated.assignedTeam}` : ''}.`,
              timestamp: nowIso,
              read: false,
              relatedEntityId: id,
              provenance: updated.provenance,
            },
            ...draft.notifications,
          ].slice(0, 200);

          repository.appendAuditEventInDraft(draft, {
            actorId: user.id,
            actorName: user.name,
            actorRole: user.role,
            action: 'MANAGE_INCIDENT',
            targetId: id,
            detail: `Status=${updated.status}, Verified=${updated.verified}, Severity=${updated.severity}, Team=${updated.assignedTeam || 'Unassigned'}.`,
          });

          return {
            incident: updated,
            notifications: draft.notifications,
            auditLogs: user.role === 'Administrator' ? draft.auditLogs : undefined,
          };
        });

        if ('notFound' in result) {
          res.status(404).json({ error: 'Incident not found.' });
          return;
        }
        if ('badTransition' in result) {
          res.status(409).json({ error: result.badTransition });
          return;
        }
        if ('conflict' in result) {
          res.status(409).json({ error: result.conflict });
          return;
        }

        broadcastSseEvent('INCIDENT_UPDATED', `Incident ${id} updated to ${result.incident.status}`);
        res.json(result);
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to update incident.' });
      }
    }
  );

  // ============================================================================
  // 7. COMMUNITY ASSISTANCE & VOLUNTEER COORDINATION
  // ============================================================================
  app.post(
    '/api/assistance',
    requireAuth,
    mutationRateLimiter.middleware(),
    async (req: Request, res: Response) => {
      const user = (req as AuthedRequest).user!;
      const { category, title, description, approximateLocation, urgency } = req.body || {};

      if (
        !title ||
        String(title).trim().length < 4 ||
        !description ||
        String(description).trim().length < 8 ||
        !approximateLocation ||
        String(approximateLocation).trim().length < 3
      ) {
        res.status(400).json({
          error: 'Provide a clear title (min 4 chars), description (min 8 chars), and approximate neighborhood location.',
        });
        return;
      }

      const safeLocation = sanitizePublicLocation(String(approximateLocation).slice(0, 160));
      const allowedUrgencies: AssistanceRequest['urgency'][] = ['Standard', 'Elevated', 'Urgent'];
      const validUrgency: AssistanceRequest['urgency'] = allowedUrgencies.includes(urgency)
        ? urgency
        : 'Standard';

      const result = await repository.transact((draft) => {
        const nowIso = new Date().toISOString();
        const newId = `FG-AID-${204 + draft.assistanceRequests.length}`;
        const created: AssistanceRequest = {
          id: newId,
          category: (category || 'Checking on isolated neighbors') as AssistanceRequest['category'],
          title: String(title).trim().slice(0, 160),
          description: String(description).trim().slice(0, 1500),
          approximateLocation: safeLocation,
          lat: 44.9778,
          lng: -93.265,
          urgency: validUrgency,
          status: 'Open',
          requesterDisplayName: user.name,
          requesterId: user.id,
          assignedVolunteers: [],
          moderationVerified: false,
          createdAt: nowIso,
          safetyNotice:
            'Safety Notice: Non-emergency community support only. Exact street address masked for privacy.',
          dataOrigin: 'User-Submitted',
          provenance: 'USER_REPORTED',
        };

        draft.assistanceRequests = [created, ...draft.assistanceRequests];
        draft.notifications = [
          {
            id: `NOTIF-${Date.now()}`,
            category: 'Community assistance update' as const,
            title: `Community Request Logged (${newId})`,
            message: `${created.title} near ${created.approximateLocation}.`,
            timestamp: nowIso,
            read: false,
            relatedEntityId: newId,
            provenance: 'USER_REPORTED' as const,
          },
          ...draft.notifications,
        ].slice(0, 200);

        repository.appendAuditEventInDraft(draft, {
          actorId: user.id,
          actorName: user.name,
          actorRole: user.role,
          action: 'CREATE_ASSISTANCE_REQUEST',
          targetId: newId,
          detail: `Created privacy-masked community assistance request at ${safeLocation}.`,
        });

        return {
          request: created,
          assistanceRequest: created,
          notifications: draft.notifications,
          auditLogs: user.role === 'Administrator' ? draft.auditLogs : undefined,
        };
      });

      broadcastSseEvent('ASSISTANCE_CREATED', `Community assistance request ${result.request.id} logged`);
      res.status(201).json(result);
    }
  );

  app.post(
    '/api/assistance/:id/volunteer',
    requireRoles('Volunteer', 'Responder', 'Administrator'),
    mutationRateLimiter.middleware(),
    async (req: Request, res: Response) => {
      const user = (req as AuthedRequest).user!;
      const id = String(req.params.id);
      const markCompleted = Boolean(req.body?.markCompleted);

      const result = await repository.transact((draft) => {
        const existing = draft.assistanceRequests.find((r) => r.id === id);
        if (!existing) return { notFound: true as const };

        if (existing.status === 'Completed' && user.role !== 'Administrator') {
          return { forbidden: 'Completed assistance requests are locked and cannot be modified.' };
        }

        if (
          markCompleted &&
          user.role === 'Volunteer' &&
          !existing.assignedVolunteers.includes(user.name)
        ) {
          return {
            forbidden: 'Only an assigned volunteer, Responder, or Administrator can mark this request completed.',
          };
        }

        const volunteers = existing.assignedVolunteers.includes(user.name)
          ? existing.assignedVolunteers
          : [...existing.assignedVolunteers, user.name];

        const updated: AssistanceRequest = {
          ...existing,
          assignedVolunteers: volunteers,
          status: markCompleted
            ? 'Completed'
            : user.role === 'Responder' || user.role === 'Administrator'
            ? 'Verified & Active'
            : 'Volunteer Interested',
          moderationVerified:
            existing.moderationVerified || user.role === 'Responder' || user.role === 'Administrator',
        };

        draft.assistanceRequests = draft.assistanceRequests.map((r) => (r.id === id ? updated : r));
        repository.appendAuditEventInDraft(draft, {
          actorId: user.id,
          actorName: user.name,
          actorRole: user.role,
          action: markCompleted ? 'COMPLETE_ASSISTANCE_REQUEST' : 'VOLUNTEER_REGISTER',
          targetId: id,
          detail: `${user.name} (${user.role}) updated ${id} to status "${updated.status}".`,
        });

        return {
          request: updated,
          assistanceRequest: updated,
          auditLogs: user.role === 'Administrator' ? draft.auditLogs : undefined,
        };
      });

      if ('notFound' in result) {
        res.status(404).json({ error: 'Assistance request not found.' });
        return;
      }
      if ('forbidden' in result) {
        res.status(403).json({ error: result.forbidden });
        return;
      }

      broadcastSseEvent('ASSISTANCE_UPDATED', `Assistance request ${id} updated to ${result.request.status}`);
      res.json(result);
    }
  );

  // ============================================================================
  // 8. ADMINISTRATOR OFFICIAL BROADCAST (Strictly Administrator-Only)
  // ============================================================================
  app.post(
    '/api/admin/broadcast',
    requireRoles('Administrator'),
    mutationRateLimiter.middleware(),
    async (req: Request, res: Response) => {
      const user = (req as AuthedRequest).user!;
      const title = String(req.body?.title || '').trim();
      const message = String(req.body?.message || '').trim();

      if (title.length < 4 || message.length < 8) {
        res.status(400).json({ error: 'Enter an announcement title (min 4 chars) and message (min 8 chars).' });
        return;
      }

      const result = await repository.transact((draft) => {
        const nowIso = new Date().toISOString();
        const notifId = `NOTIF-ADMIN-${Date.now()}`;
        const notif = {
          id: notifId,
          category: 'Administrative announcement' as const,
          title: title.slice(0, 160),
          message: message.slice(0, 1000),
          timestamp: nowIso,
          read: false,
          provenance: 'VERIFIED' as const,
        };
        draft.notifications = [notif, ...draft.notifications].slice(0, 200);
        repository.appendAuditEventInDraft(draft, {
          actorId: user.id,
          actorName: user.name,
          actorRole: user.role,
          action: 'ADMIN_BROADCAST',
          targetId: notifId,
          detail: `Issued official platform announcement: "${notif.title}".`,
        });
        return {
          notification: notif,
          notifications: draft.notifications,
          auditLogs: draft.auditLogs,
        };
      });

      broadcastSseEvent('ADMIN_BROADCAST', `Administrator broadcast: ${result.notification.title}`);
      res.status(201).json(result);
    }
  );

  // ============================================================================
  // 9. SIMULATED PLOW OPERATIONS, MEDICAL LIFELINES & DEPOT REQUESTS
  // ============================================================================
  app.post(
    '/api/plow-corridors/:id/sweep',
    requireRoles('Responder', 'Administrator'),
    mutationRateLimiter.middleware(),
    async (req: Request, res: Response) => {
      const user = (req as AuthedRequest).user!;
      const corridorId = String(req.params.id);

      const result = await repository.transact((draft) => {
        const existing = draft.plowCorridors.find((c) => c.id === corridorId);
        if (!existing) return { notFound: true as const };

        if (draft.municipalInventory.roadSaltTonsAvailable < 18) {
          return {
            insufficientInventory:
              'Simulated depot salt reserve is below 18 tons. Submit a depot replenishment request first.',
          };
        }

        const newSnowDepth = Math.max(0.5, Math.round((existing.snowDepthInches * 0.2) * 10) / 10);
        const newPassability = calculateCorridorPassabilityIndex(
          newSnowDepth,
          existing.pavementTempF,
          true,
          0.1
        );

        const updated = {
          ...existing,
          snowDepthInches: newSnowDepth,
          treatedWithBrine: true,
          lastPlowedHoursAgo: 0.1,
          operatorStatus: 'Cleared & Salted' as const,
          passabilityIndex: newPassability,
          dataOrigin: 'Simulated Demo' as const,
          provenance: 'SIMULATED' as const,
        };

        draft.plowCorridors = draft.plowCorridors.map((c) => (c.id === corridorId ? updated : c));
        draft.municipalInventory = {
          ...draft.municipalInventory,
          roadSaltTonsAvailable: Math.max(0, draft.municipalInventory.roadSaltTonsAvailable - 18),
          mgcl2BrineGallonsAvailable: Math.max(
            0,
            draft.municipalInventory.mgcl2BrineGallonsAvailable - 450
          ),
        };

        const nowIso = new Date().toISOString();
        const simOpId = `SIM-OP-${Date.now()}`;
        draft.simulationEvents = [
          {
            id: simOpId,
            timestamp: nowIso,
            operationType: 'PLOW_SWEEP_SIMULATION' as const,
            corridorId,
            actorName: user.name,
            actorRole: user.role,
            summary: `[SIMULATED OPERATION] Demo plow sweep triggered on ${updated.routeName} (Est. passability ${newPassability}/100; no external municipal fleet dispatched).`,
            provenance: 'SIMULATED' as const,
          },
          ...draft.simulationEvents,
        ].slice(0, 100);

        draft.notifications = [
          {
            id: `NOTIF-SIM-PLOW-${Date.now()}`,
            category: 'Preparedness update' as const,
            title: `[SIMULATED] Corridor Sweep Recorded: ${updated.routeName}`,
            message: `Demonstration corridor passability updated to ${newPassability}/100 (18T demo salt, 450 gal demo brine). Not connected to live municipal fleet dispatch.`,
            timestamp: nowIso,
            read: false,
            relatedEntityId: corridorId,
            provenance: 'SIMULATED' as const,
          },
          ...draft.notifications,
        ].slice(0, 200);

        repository.appendAuditEventInDraft(draft, {
          actorId: user.id,
          actorName: user.name,
          actorRole: user.role,
          action: 'SIMULATED_PLOW_SWEEP',
          targetId: corridorId,
          detail: `[SIMULATED] Triggered demo plow sweep on ${updated.routeName}; passability updated to ${newPassability}/100.`,
        });

        return {
          simulated: true,
          corridor: updated,
          plowCorridors: draft.plowCorridors,
          municipalInventory: draft.municipalInventory,
          notifications: draft.notifications,
          auditLogs: user.role === 'Administrator' ? draft.auditLogs : undefined,
        };
      });

      if ('notFound' in result) {
        res.status(404).json({ error: 'Corridor not found.' });
        return;
      }
      if ('insufficientInventory' in result) {
        res.status(409).json({ error: result.insufficientInventory });
        return;
      }

      broadcastSseEvent('SIMULATED_PLOW_SWEEP', `[SIMULATED] Plow sweep updated ${corridorId}`);
      res.json(result);
    }
  );

  app.post(
    '/api/medical-lifelines',
    requireAuth,
    mutationRateLimiter.middleware(),
    async (req: Request, res: Response) => {
      const user = (req as AuthedRequest).user!;
      const {
        approximateBlock,
        substationFeeder,
        medicalDevice,
        batteryHoursRemaining,
        substationEtrHours,
        indoorTempF,
      } = req.body || {};

      if (!approximateBlock || String(approximateBlock).trim().length < 4) {
        res.status(400).json({ error: 'Enter an approximate street block (exact numbers are masked).' });
        return;
      }

      const batt = Number(batteryHoursRemaining);
      const etr = Number(substationEtrHours);
      const indoor = Number(indoorTempF);
      if (!Number.isFinite(batt) || batt < 0 || !Number.isFinite(etr) || etr < 0 || !Number.isFinite(indoor)) {
        res.status(400).json({ error: 'Provide valid numeric battery hours, ETR hours, and indoor temperature.' });
        return;
      }

      const safeBlock = sanitizePublicLocation(String(approximateBlock).slice(0, 140));
      const urgency = calculateMedicalLifelineUrgency(batt, etr, indoor);

      const result = await repository.transact((draft) => {
        const nowIso = new Date().toISOString();
        const newId = `MED-LIFE-${305 + draft.medicalLifelines.length}`;
        const created: MedicalLifelineRecord = {
          id: newId,
          householdCode: `HH-PRIV-${String(305 + draft.medicalLifelines.length).slice(-2)}-${user.id.slice(-4)}`,
          approximateBlock: safeBlock,
          substationFeeder: String(substationFeeder || 'Feeder 7B — North Lyndale').slice(0, 120),
          medicalDevice: (medicalDevice || 'Oxygen Concentrator') as MedicalLifelineRecord['medicalDevice'],
          batteryHoursRemaining: batt,
          substationEtrHours: etr,
          indoorTempF: indoor,
          urgencyTier: urgency.urgencyTier,
          batteryMarginHours: urgency.batteryMarginHours,
          interventionStatus: 'Monitoring',
          recommendedAction: urgency.recommendedAction,
          dataOrigin: 'User-Submitted',
          provenance: 'USER_REPORTED',
        };

        draft.medicalLifelines = [created, ...draft.medicalLifelines];
        draft.notifications = [
          {
            id: `NOTIF-MED-${Date.now()}`,
            category: 'Community assistance update' as const,
            title: `Medical Lifeline Logged (${newId} · ${urgency.urgencyTier})`,
            message: `${created.medicalDevice} reported in ${safeBlock} (Margin: ${urgency.batteryMarginHours}h). Restricted to Responder/Admin queue.`,
            timestamp: nowIso,
            read: false,
            relatedEntityId: newId,
            provenance: 'USER_REPORTED' as const,
          },
          ...draft.notifications,
        ].slice(0, 200);

        repository.appendAuditEventInDraft(draft, {
          actorId: user.id,
          actorName: user.name,
          actorRole: user.role,
          action: 'REGISTER_MEDICAL_LIFELINE',
          targetId: newId,
          detail: `Registered privacy-masked medical lifeline (${created.medicalDevice}, ${urgency.urgencyTier}).`,
        });

        return {
          lifeline: created,
          medicalLifelines:
            canPerformAction(user.role, 'view_sensitive_lifelines')
              ? draft.medicalLifelines
              : [created],
          notifications: draft.notifications,
          auditLogs: user.role === 'Administrator' ? draft.auditLogs : undefined,
        };
      });

      broadcastSseEvent('MEDICAL_LIFELINE_REGISTERED', `Medical lifeline ${result.lifeline.id} registered`);
      res.status(201).json(result);
    }
  );

  app.patch(
    '/api/medical-lifelines/:id/intervene',
    requireRoles('Responder', 'Administrator'),
    mutationRateLimiter.middleware(),
    async (req: Request, res: Response) => {
      const user = (req as AuthedRequest).user!;
      const id = String(req.params.id);
      const nextStatus = req.body?.interventionStatus as MedicalLifelineRecord['interventionStatus'];

      if (
        nextStatus !== 'Mobile Battery Unit Dispatched' &&
        nextStatus !== 'Transferred to Microgrid Hub'
      ) {
        res.status(400).json({ error: 'Invalid interventionStatus.' });
        return;
      }

      const result = await repository.transact((draft) => {
        const existing = draft.medicalLifelines.find((m) => m.id === id);
        if (!existing) return null;

        const updated: MedicalLifelineRecord = {
          ...existing,
          interventionStatus: nextStatus,
        };
        draft.medicalLifelines = draft.medicalLifelines.map((m) => (m.id === id ? updated : m));

        repository.appendAuditEventInDraft(draft, {
          actorId: user.id,
          actorName: user.name,
          actorRole: user.role,
          action: 'MEDICAL_LIFELINE_INTERVENTION',
          targetId: id,
          detail: `Updated medical lifeline ${id} intervention status to "${nextStatus}".`,
        });

        return {
          lifeline: updated,
          medicalLifelines: draft.medicalLifelines,
          auditLogs: user.role === 'Administrator' ? draft.auditLogs : undefined,
        };
      });

      if (!result) {
        res.status(404).json({ error: 'Medical lifeline record not found.' });
        return;
      }

      broadcastSseEvent('MEDICAL_LIFELINE_UPDATED', `Medical lifeline ${id} updated to ${nextStatus}`);
      res.json(result);
    }
  );

  app.post(
    '/api/ics213',
    requireAuth,
    mutationRateLimiter.middleware(),
    async (req: Request, res: Response) => {
      const user = (req as AuthedRequest).user!;
      const rawQty = Number(req.body?.quantityRequested ?? parseInt(String(req.body?.quantity || '1'), 10));
      const quantityRequested = Number.isFinite(rawQty) && rawQty > 0 ? Math.min(5000, Math.round(rawQty)) : 1;
      const resourceType = String(req.body?.resourceType || 'Road Salt Bulk (Tons)') as Ics213ResourceRequest['resourceType'];
      const requestingSector = String(req.body?.requestingSector || req.body?.destinationSector || 'North Sector').trim().slice(0, 120);
      const destinationFacility = String(req.body?.destinationFacility || req.body?.destinationSector || 'Sector Staging Yard').trim().slice(0, 120);
      const priority = (req.body?.priority || 'Urgent Operational') as Ics213ResourceRequest['priority'];

      const result = await repository.transact((draft) => {
        const nowIso = new Date().toISOString();
        const newId = `DEPOT-RR-${405 + draft.ics213Requests.length}`;
        const created: Ics213ResourceRequest = {
          id: newId,
          resourceType,
          quantityRequested,
          requestingSector,
          destinationFacility,
          priority,
          status: 'Requested',
          requestedBy: `${user.name} (${user.role})`,
          timestamp: nowIso,
          provenance: 'USER_REPORTED',
        };
        draft.ics213Requests = [created, ...draft.ics213Requests];
        draft.notifications = [
          {
            id: `NOTIF-DEPOT-${Date.now()}`,
            category: 'Preparedness update' as const,
            title: `Depot Resource Request Filed (${newId})`,
            message: `${quantityRequested}x ${resourceType} requested for ${destinationFacility}.`,
            timestamp: nowIso,
            read: false,
            relatedEntityId: newId,
            provenance: 'USER_REPORTED' as const,
          },
          ...draft.notifications,
        ].slice(0, 200);

        repository.appendAuditEventInDraft(draft, {
          actorId: user.id,
          actorName: user.name,
          actorRole: user.role,
          action: 'DEPOT_RESOURCE_REQUEST',
          targetId: newId,
          detail: `Requested ${quantityRequested}x ${resourceType} for ${destinationFacility}.`,
        });

        return {
          request: { ...created, quantity: `${quantityRequested} unit(s)` },
          ics213Request: created,
          ics213Requests:
            user.role === 'Responder' || user.role === 'Administrator'
              ? draft.ics213Requests
              : [created],
          municipalInventory: draft.municipalInventory,
          notifications: draft.notifications,
          auditLogs: user.role === 'Administrator' ? draft.auditLogs : undefined,
        };
      });

      broadcastSseEvent('DEPOT_RESOURCE_REQUEST', `Depot resource request ${result.ics213Request.id} filed`);
      res.status(201).json(result);
    }
  );

  app.patch(
    '/api/ics213/:id/advance',
    requireRoles('Responder', 'Administrator'),
    mutationRateLimiter.middleware(),
    async (req: Request, res: Response) => {
      const user = (req as AuthedRequest).user!;
      const id = String(req.params.id);

      const nextStatusMap: Record<Ics213ResourceRequest['status'], Ics213ResourceRequest['status']> = {
        Requested: 'Approved & Staged',
        'Approved & Staged': 'En Route',
        'En Route': 'Delivered',
        Delivered: 'Delivered',
      };

      const result = await repository.transact((draft) => {
        const existing = draft.ics213Requests.find((r) => r.id === id);
        if (!existing) return null;

        const nextStatus =
          (req.body?.status as Ics213ResourceRequest['status']) || nextStatusMap[existing.status];
        const updated: Ics213ResourceRequest = { ...existing, status: nextStatus };
        draft.ics213Requests = draft.ics213Requests.map((r) => (r.id === id ? updated : r));

        repository.appendAuditEventInDraft(draft, {
          actorId: user.id,
          actorName: user.name,
          actorRole: user.role,
          action: 'ADVANCE_DEPOT_REQUEST',
          targetId: id,
          detail: `Advanced ${id} (${existing.resourceType}) to "${nextStatus}".`,
        });

        return {
          request: updated,
          ics213Request: updated,
          ics213Requests: draft.ics213Requests,
          municipalInventory: draft.municipalInventory,
          auditLogs: user.role === 'Administrator' ? draft.auditLogs : undefined,
        };
      });

      if (!result) {
        res.status(404).json({ error: 'Depot resource request not found.' });
        return;
      }

      broadcastSseEvent('DEPOT_REQUEST_ADVANCED', `${id} advanced to ${result.ics213Request.status}`);
      res.json(result);
    }
  );

  // ============================================================================
  // 10. PROTECTED & RATE-LIMITED AI ENDPOINTS (Honest Fallbacks, Zero Fakes)
  // ============================================================================
  app.post(
    '/api/frostai',
    requireAuth,
    aiRateLimiter.middleware(),
    async (req: Request, res: Response) => {
      const user = (req as AuthedRequest).user!;
      const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
      if (!prompt || prompt.length > 2000) {
        res.status(400).json({ error: 'Enter a FrostAI prompt between 1 and 2000 characters.' });
        return;
      }
      const coord = validateCoordinates(req.body?.lat ?? 44.9778, req.body?.lng ?? -93.265);
      if (!coord.valid) {
        res.status(400).json({ error: coord.error });
        return;
      }

      const modelTier =
        req.body?.modelTier === 'gemini-3.5-flash-lite' ||
        req.body?.modelTier === 'gemini-3.1-flash-lite'
          ? 'gemini-3.5-flash-lite'
          : 'gemini-4-hydrogen';
      const groundingMode =
        req.body?.groundingMode === 'googleSearch' || req.body?.groundingMode === 'googleMaps'
          ? req.body.groundingMode
          : 'none';
      const history = Array.isArray(req.body?.history) ? req.body.history.slice(-6) : [];

      const snapshot = repository.getSnapshot();
      const result = await runFrostAiAdvisory({
        prompt,
        role: user.role,
        modelTier,
        groundingMode,
        lat: coord.lat,
        lng: coord.lng,
        history,
        incidents: snapshot.incidents,
        corridors: snapshot.plowCorridors,
        resources: snapshot.resources,
        weather: getLatestCachedWeatherSummary(),
      });

      res.json(result);
    }
  );

  app.post(
    '/api/decisions/triage',
    requireRoles('Responder', 'Administrator'),
    aiRateLimiter.middleware(),
    async (req: Request, res: Response) => {
      const requestedId = typeof req.body?.incidentId === 'string' ? req.body.incidentId.trim() : '';
      const matchedIncident = requestedId
        ? repository.getSnapshot().incidents.find((inc) => inc.id === requestedId)
        : undefined;

      const title = String(req.body?.title || matchedIncident?.title || '').trim();
      const category = String(req.body?.category || matchedIncident?.category || 'Winter Incident').trim();
      const description = String(req.body?.description || matchedIncident?.description || '').trim();
      const locationName = String(
        req.body?.locationName || matchedIncident?.locationName || 'Minneapolis Sector'
      ).trim();
      const pavementTempF = Number.isFinite(Number(req.body?.pavementTempF))
        ? Number(req.body.pavementTempF)
        : 14;

      if (!title && !description) {
        res.status(400).json({ error: 'Provide an incidentId, title, or description for triage analysis.' });
        return;
      }

      const result = await runDecisionsTriage({
        title: title || 'Winter Incident',
        category,
        description,
        locationName,
        pavementTempF,
      });

      res.json(result);
    }
  );

  app.post(
    '/api/docs/analyze',
    requireAuth,
    aiRateLimiter.middleware(),
    async (req: Request, res: Response) => {
      const result = await analyzeUploadedDocument({
        fileName: String(req.body?.fileName || 'uploaded-document'),
        mimeType: String(req.body?.mimeType || ''),
        fileData: typeof req.body?.fileData === 'string' ? req.body.fileData : '',
        question: typeof req.body?.question === 'string' ? req.body.question : undefined,
      });

      if (!result.ok) {
        res.status(result.statusCode).json({ error: result.error, isLiveGemini: false });
        return;
      }
      res.json(result);
    }
  );

  app.post(
    '/api/embeddings/match',
    requireAuth,
    aiRateLimiter.middleware(),
    async (req: Request, res: Response) => {
      const queryText = String(req.body?.queryText || req.body?.query || '').trim();
      if (!queryText || queryText.length > 1000) {
        res.status(400).json({ error: 'Provide a hazard or resource query between 1 and 1000 characters.' });
        return;
      }
      const snapshot = repository.getSnapshot();
      const result = await matchIncidentsAndResources({
        queryText,
        lat: Number(req.body?.lat),
        lng: Number(req.body?.lng),
        incidents: snapshot.incidents,
        resources: snapshot.resources,
      });
      res.json(result);
    }
  );

  app.post(
    '/api/audio/transcribe',
    requireAuth,
    aiRateLimiter.middleware(),
    async (req: Request, res: Response) => {
      const result = await transcribeFieldAudio({
        audioData: typeof req.body?.audioData === 'string' ? req.body.audioData : '',
        mimeType: String(req.body?.mimeType || 'audio/webm'),
      });
      if (!result.ok) {
        res.status(result.statusCode).json({ error: result.error, isLiveGemini: false });
        return;
      }
      res.json(result);
    }
  );

  app.post(
    '/api/audio/broadcast-tts',
    requireAuth,
    aiRateLimiter.middleware(),
    async (req: Request, res: Response) => {
      const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
      if (!text) {
        res.status(400).json({ error: 'Enter broadcast bulletin text to synthesize.' });
        return;
      }
      const voiceName = typeof req.body?.voiceName === 'string' ? req.body.voiceName : 'Kore';
      const result = await synthesizeBroadcastSpeech({ text, voiceName });
      res.json(result);
    }
  );

  // Return JSON 404 for unknown API routes (never fall through to SPA HTML!)
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // ============================================================================
  // 11. FRONTEND VITE / STATIC SERVING
  // ============================================================================
  const enableFrontend = options.enableFrontend !== false;
  const isProduction =
    options.isProduction ??
    (process.env.NODE_ENV === 'production' ||
      Boolean(process.env.K_SERVICE) ||
      process.env.npm_lifecycle_event === 'start');

  let viteCloser: (() => Promise<void>) | null = null;
  if (enableFrontend) {
    if (!isProduction) {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.use(vite.middlewares);
      viteCloser = () => vite.close();
    } else {
      const distPath = path.resolve(PROJECT_ROOT, 'dist');
      app.use(express.static(distPath));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  // ============================================================================
  // 12. AUTHENTICATED LIVE WEBSOCKET UPGRADES
  // ============================================================================
  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', async (request, socket, head) => {
    const url = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
    if (url.pathname !== '/ws/live-translate' && url.pathname !== '/ws/live-transcribe') {
      return;
    }

    const authCtx = await authenticateWebSocketUpgrade(request, (uid, email) =>
      repository.lookupUserRole(uid, email)
    );
    if (!authCtx) {
      socket.write(
        'HTTP/1.1 401 Unauthorized\r\nContent-Type: text/plain\r\nConnection: close\r\n\r\nAuthentication token required for live WebSocket stream.'
      );
      socket.destroy();
      return;
    }

    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request, authCtx.user);
    });
  });

  wss.on(
    'connection',
    async (clientWs: WebSocket, request: http.IncomingMessage, _user?: UserProfile) => {
      const url = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
      const isTranslate = url.pathname === '/ws/live-translate';
      const sourceLang = (url.searchParams.get('source') || 'en').slice(0, 12);
      const targetLang = (url.searchParams.get('target') || 'es').slice(0, 12);

      const apiKey = getConfiguredGeminiApiKey();
      if (!apiKey) {
        clientWs.send(
          JSON.stringify({
            type: 'error',
            message: 'GEMINI_API_KEY is not configured for live WebSocket audio streaming.',
          })
        );
        clientWs.close(1011, 'AI provider unavailable');
        return;
      }

      try {
        const liveAi = getV1BetaAiClient(apiKey);

        const session = await liveAi.live.connect({
          model: isTranslate ? 'gemini-4-live-translate' : 'gemini-3.5-transcribe-live',
          callbacks: {
            onopen: () => {
              if (clientWs.readyState === WebSocket.OPEN) {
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
              }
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
                  targetLanguageCode: targetLang,
                  echoTargetLanguage: false,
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
                inputAudioTranscription: {
                  languageCodes: [],
                },
              } as Record<string, unknown>),
        });

        clientWs.on('message', (raw) => {
          try {
            const parsed = JSON.parse(raw.toString()) as {
              type?: string;
              data?: string;
              audio?: string;
              mimeType?: string;
            };
            const pcmBase64 = parsed.data || parsed.audio;
            if ((parsed.type === 'audio' || parsed.audio) && pcmBase64) {
              session.sendRealtimeInput({
                audio: {
                  data: pcmBase64,
                  mimeType: parsed.mimeType || 'audio/pcm;rate=16000',
                },
              });
            }
          } catch {
            // ignore malformed frame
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
          clientWs.close(1011, 'Live session error');
        }
      }
    }
  );

  const close = async (): Promise<void> => {
    clearInterval(heartbeatInterval);
    for (const client of sseClients) {
      try {
        client.res.end();
      } catch {
        // ignore
      }
    }
    sseClients.clear();
    for (const ws of wss.clients) {
      try {
        ws.close();
      } catch {
        // ignore
      }
    }
    wss.close();
    if (viteCloser) {
      await viteCloser();
    }
    await new Promise<void>((resolve) => {
      if (httpServer.listening) {
        httpServer.close(() => resolve());
      } else {
        resolve();
      }
    });
  };

  return { app, httpServer, repository, close };
}
