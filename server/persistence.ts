import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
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
} from '../src/data/frostguardSeed.ts';
import {
  computeAuditHash,
  verifyAuditChainIntegrity,
  type AppNotification,
  type AssistanceRequest,
  type AuditLogEntry,
  type EmergencyResource,
  type Ics213ResourceRequest,
  type IncidentRecord,
  type MedicalLifelineRecord,
  type MunicipalInventorySnapshot,
  type PlowCorridor,
  type SubstationFeederPolygon,
  type UserRole,
} from '../src/utils/frostguardLogic.ts';
import { logStructured } from './security.ts';

export interface SimulationOperationRecord {
  id: string;
  timestamp: string;
  operationType: 'PLOW_SWEEP_SIMULATION' | 'DEMO_INVENTORY_DISPATCH';
  corridorId?: string;
  actorName: string;
  actorRole: UserRole;
  summary: string;
  provenance: 'SIMULATED';
}

export interface PersistedUserRoleRecord {
  uid: string;
  email: string;
  name: string;
  role: UserRole;
  updatedAt: string;
}

export interface IdempotencyRecord {
  statusCode: number;
  responseBody: unknown;
  createdAt: string;
}

export interface FrostlineDatabaseSnapshot {
  schemaVersion: number;
  updatedAt: string;
  incidents: IncidentRecord[];
  assistanceRequests: AssistanceRequest[];
  resources: EmergencyResource[];
  notifications: AppNotification[];
  auditLogs: AuditLogEntry[];
  plowCorridors: PlowCorridor[];
  medicalLifelines: MedicalLifelineRecord[];
  substationPolygons: SubstationFeederPolygon[];
  ics213Requests: Ics213ResourceRequest[];
  municipalInventory: MunicipalInventorySnapshot;
  simulationEvents: SimulationOperationRecord[];
  users: Record<string, PersistedUserRoleRecord>;
  idempotencyKeys: Record<string, IdempotencyRecord>;
}

const SCHEMA_VERSION = 2;
const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;

function rebuildSeedAuditLogs(): AuditLogEntry[] {
  // INITIAL_AUDIT_LOGS are stored newest-first; build genuine FIPS 180-4 SHA-256 chain oldest-first
  const oldestFirst = [...INITIAL_AUDIT_LOGS].reverse();
  let prevHash = 'GENESIS_00000000';
  const rebuilt: AuditLogEntry[] = [];
  for (const item of oldestFirst) {
    const entryHash = computeAuditHash(
      {
        id: item.id,
        timestamp: item.timestamp,
        actorId: 'seed-system',
        actorName: item.actorName,
        actorRole: item.actorRole,
        action: item.action,
        targetId: item.targetId,
        detail: item.detail,
      },
      prevHash
    );
    rebuilt.push({
      ...item,
      actorId: 'seed-system',
      prevHash,
      entryHash,
    });
    prevHash = entryHash;
  }
  return rebuilt.reverse();
}

function buildSeedSnapshot(): FrostlineDatabaseSnapshot {
  return {
    schemaVersion: SCHEMA_VERSION,
    updatedAt: new Date().toISOString(),
    incidents: structuredClone(INITIAL_FG_INCIDENTS).map((inc) => ({
      ...inc,
      provenance: inc.dataOrigin === 'Simulated Demo' ? 'SIMULATED' : 'USER_REPORTED',
    })),
    assistanceRequests: structuredClone(INITIAL_ASSISTANCE_REQUESTS).map((req) => ({
      ...req,
      provenance: req.dataOrigin === 'Simulated Demo' ? 'SIMULATED' : 'USER_REPORTED',
    })),
    resources: structuredClone(INITIAL_EMERGENCY_RESOURCES).map((r) => ({
      ...r,
      provenance: 'SIMULATED',
      operationalStatus: 'Open',
    })),
    notifications: structuredClone(INITIAL_NOTIFICATIONS).map((n) => ({
      ...n,
      provenance: 'SIMULATED',
    })),
    auditLogs: rebuildSeedAuditLogs(),
    plowCorridors: structuredClone(INITIAL_PLOW_CORRIDORS).map((c) => ({
      ...c,
      provenance: 'SIMULATED',
    })),
    medicalLifelines: structuredClone(INITIAL_MEDICAL_LIFELINES).map((m) => ({
      ...m,
      provenance: 'SIMULATED',
    })),
    substationPolygons: structuredClone(INITIAL_SUBSTATION_POLYGONS).map((s) => ({
      ...s,
      provenance: 'SIMULATED',
    })),
    ics213Requests: structuredClone(INITIAL_ICS213_REQUESTS).map((r) => ({
      ...r,
      provenance: 'SIMULATED',
    })),
    municipalInventory: structuredClone(INITIAL_MUNICIPAL_INVENTORY),
    simulationEvents: [],
    users: {},
    idempotencyKeys: {},
  };
}

function isSafeDirectoryCandidate(dir?: string): dir is string {
  if (!dir) return false;
  const trimmed = dir.trim();
  if (trimmed.length === 0) return false;
  // Never allow API-key or token-like strings to be used as directory paths
  if (/^(AQ\.|AIza|sk-|ya29\.|ghp_)/i.test(trimmed)) return false;
  return true;
}

function resolveWritableDataDir(explicitDir?: string): string {
  const candidates = [
    explicitDir,
    process.env.FROSTLINE_DATA_DIR,
    path.resolve(process.cwd(), '.frostline-data'),
    path.join(os.tmpdir(), 'frostline-data'),
  ].filter(isSafeDirectoryCandidate);

  for (const dir of candidates) {
    try {
      fs.mkdirSync(dir, { recursive: true });
      const probe = path.join(dir, `.write-probe-${process.pid}`);
      fs.writeFileSync(probe, 'ok', 'utf8');
      fs.unlinkSync(probe);
      return dir;
    } catch {
      // try next candidate
    }
  }
  throw new Error('No writable directory available for Frostline durable state persistence.');
}

/**
 * Concurrency-safe, atomic file-backed durable repository (write-temp + fs.renameSync).
 * Preserves submitted incidents, responder updates, assistance requests, audit chain,
 * and idempotency keys across server restarts.
 */
export class FrostlineRepository {
  public readonly dataDir: string;
  public readonly dbFilePath: string;
  private state: FrostlineDatabaseSnapshot;
  private writeChain: Promise<void> = Promise.resolve();
  private persistedWriteCount = 0;

  constructor(explicitDataDir?: string) {
    this.dataDir = resolveWritableDataDir(explicitDataDir);
    this.dbFilePath = path.join(this.dataDir, 'frostline-state.v2.json');
    this.state = this.loadOrInitialize();
  }

  private loadOrInitialize(): FrostlineDatabaseSnapshot {
    if (fs.existsSync(this.dbFilePath)) {
      try {
        const raw = fs.readFileSync(this.dbFilePath, 'utf8');
        const parsed = JSON.parse(raw) as Partial<FrostlineDatabaseSnapshot>;
        if (
          parsed &&
          parsed.schemaVersion === SCHEMA_VERSION &&
          Array.isArray(parsed.incidents) &&
          Array.isArray(parsed.auditLogs)
        ) {
          const seed = buildSeedSnapshot();
          const hydrated: FrostlineDatabaseSnapshot = {
            ...seed,
            ...parsed,
            users: parsed.users || {},
            idempotencyKeys: parsed.idempotencyKeys || {},
            simulationEvents: Array.isArray(parsed.simulationEvents) ? parsed.simulationEvents : [],
          };
          logStructured('INFO', 'persistence_hydrated', {
            dbFilePath: this.dbFilePath,
            incidentCount: hydrated.incidents.length,
            auditCount: hydrated.auditLogs.length,
          });
          return hydrated;
        }
      } catch (err) {
        logStructured('WARN', 'persistence_corrupt_reinitializing', {
          dbFilePath: this.dbFilePath,
          reason: err instanceof Error ? err.message : 'parse_error',
        });
      }
    }

    const fresh = buildSeedSnapshot();
    this.writeAtomicSync(fresh);
    logStructured('INFO', 'persistence_initialized_seed', {
      dbFilePath: this.dbFilePath,
      incidentCount: fresh.incidents.length,
    });
    return fresh;
  }

  private writeAtomicSync(snapshot: FrostlineDatabaseSnapshot): void {
    const tmpPath = `${this.dbFilePath}.${process.pid}.${Date.now()}.tmp`;
    const serialized = JSON.stringify(snapshot, null, 2);
    fs.writeFileSync(tmpPath, serialized, 'utf8');
    fs.renameSync(tmpPath, this.dbFilePath);
    this.persistedWriteCount += 1;
  }

  private persistAsync(): Promise<void> {
    this.state.updatedAt = new Date().toISOString();
    const copy = structuredClone(this.state);
    this.writeChain = this.writeChain
      .then(() => {
        this.writeAtomicSync(copy);
      })
      .catch((err) => {
        logStructured('ERROR', 'persistence_write_failed', {
          reason: err instanceof Error ? err.message : 'unknown_write_error',
        });
        throw err;
      });
    return this.writeChain;
  }

  /**
   * Executes a serialized atomic transaction against the repository and guarantees durable flush before resolving.
   */
  public async transact<T>(mutator: (draft: FrostlineDatabaseSnapshot) => T): Promise<T> {
    const previous = structuredClone(this.state);
    try {
      const result = mutator(this.state);
      await this.persistAsync();
      return result;
    } catch (err) {
      this.state = previous;
      throw err;
    }
  }

  public getSnapshot(): FrostlineDatabaseSnapshot {
    return this.state;
  }

  public getPersistenceStats(): {
    engine: string;
    dbFilePath: string;
    persistedWriteCount: number;
    auditIntegrity: ReturnType<typeof verifyAuditChainIntegrity>;
    userSubmittedIncidentsCount: number;
    simulatedIncidentsCount: number;
  } {
    return {
      engine: 'Atomic File-Backed Transactional JSON Store (Firestore Client-Direct Dual Sync Enabled)',
      dbFilePath: this.dbFilePath,
      persistedWriteCount: this.persistedWriteCount,
      auditIntegrity: verifyAuditChainIntegrity(this.state.auditLogs),
      userSubmittedIncidentsCount: this.state.incidents.filter(
        (i) => i.dataOrigin !== 'Simulated Demo'
      ).length,
      simulatedIncidentsCount: this.state.incidents.filter(
        (i) => i.dataOrigin === 'Simulated Demo'
      ).length,
    };
  }

  public appendAuditEventInDraft(
    draft: FrostlineDatabaseSnapshot,
    entry: {
      actorId?: string;
      actorName: string;
      actorRole: UserRole;
      action: string;
      targetId: string;
      detail: string;
    }
  ): AuditLogEntry {
    const prevHash = draft.auditLogs[0]?.entryHash || 'GENESIS_00000000';
    const id = `AUD-${1000 + draft.auditLogs.length}`;
    const timestamp = new Date().toISOString();
    const entryHash = computeAuditHash(
      {
        id,
        timestamp,
        actorId: entry.actorId,
        actorName: entry.actorName,
        actorRole: entry.actorRole,
        action: entry.action,
        targetId: entry.targetId,
        detail: entry.detail,
      },
      prevHash
    );
    const created: AuditLogEntry = {
      id,
      timestamp,
      actorId: entry.actorId,
      actorName: entry.actorName,
      actorRole: entry.actorRole,
      action: entry.action,
      targetId: entry.targetId,
      detail: entry.detail,
      prevHash,
      entryHash,
    };
    draft.auditLogs = [created, ...draft.auditLogs].slice(0, 500);
    return created;
  }

  public lookupIdempotency(key: string): IdempotencyRecord | null {
    const existing = this.state.idempotencyKeys[key];
    if (!existing) return null;
    const ageMs = Date.now() - Date.parse(existing.createdAt);
    if (Number.isFinite(ageMs) && ageMs > IDEMPOTENCY_TTL_MS) {
      return null;
    }
    return existing;
  }

  public recordIdempotencyInDraft(
    draft: FrostlineDatabaseSnapshot,
    key: string,
    statusCode: number,
    responseBody: unknown
  ): void {
    const now = Date.now();
    // Prune expired keys
    for (const [k, rec] of Object.entries(draft.idempotencyKeys)) {
      if (now - Date.parse(rec.createdAt) > IDEMPOTENCY_TTL_MS) {
        delete draft.idempotencyKeys[k];
      }
    }
    draft.idempotencyKeys[key] = {
      statusCode,
      responseBody,
      createdAt: new Date(now).toISOString(),
    };
  }

  public lookupUserRole(uid: string, email: string): UserRole | null {
    const byUid = this.state.users[uid];
    if (byUid) return byUid.role;
    const lowerEmail = email.toLowerCase();
    for (const rec of Object.values(this.state.users)) {
      if (rec.email.toLowerCase() === lowerEmail) return rec.role;
    }
    return null;
  }

  /**
   * Resets ONLY Simulated Demo records back to seed baseline.
   * NEVER deletes user-submitted incidents, user assistance requests, or real audit history.
   */
  public async resetDemoRecordsOnly(actor: {
    id: string;
    name: string;
    role: UserRole;
  }): Promise<{ preservedUserIncidents: number; preservedUserAssistance: number }> {
    return this.transact((draft) => {
      const seed = buildSeedSnapshot();
      const userIncidents = draft.incidents.filter((i) => i.dataOrigin !== 'Simulated Demo');
      const userAssistance = draft.assistanceRequests.filter(
        (r) => r.dataOrigin !== 'Simulated Demo'
      );
      const userLifelines = draft.medicalLifelines.filter((m) => m.dataOrigin !== 'Simulated Demo');

      draft.incidents = [...userIncidents, ...seed.incidents];
      draft.assistanceRequests = [...userAssistance, ...seed.assistanceRequests];
      draft.resources = seed.resources;
      draft.plowCorridors = seed.plowCorridors;
      draft.medicalLifelines = [...userLifelines, ...seed.medicalLifelines];
      draft.substationPolygons = seed.substationPolygons;
      draft.ics213Requests = seed.ics213Requests;
      draft.municipalInventory = seed.municipalInventory;
      draft.simulationEvents = [];

      this.appendAuditEventInDraft(draft, {
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.role,
        action: 'RESET_DEMO_ENVIRONMENT',
        targetId: 'DEMO_SEED',
        detail: `Reset simulated demonstration records while preserving ${userIncidents.length} user-submitted incident(s) and ${userAssistance.length} community request(s).`,
      });

      return {
        preservedUserIncidents: userIncidents.length,
        preservedUserAssistance: userAssistance.length,
      };
    });
  }
}
