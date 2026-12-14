import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type http from 'node:http';
import type { NextFunction, Request, Response } from 'express';
import { DEMO_USERS } from '../src/data/frostguardSeed.ts';
import type { UserProfile, UserRole } from '../src/utils/frostguardLogic.ts';
import { logStructured } from './security.ts';

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

const BOOTSTRAPPED_ADMIN_EMAIL = 'chinmaylahoti33@gmail.com';
const DEMO_TOKEN_TTL_SECONDS = 4 * 60 * 60; // 4 hours

function loadFirebaseProjectId(): string {
  if (process.env.FIREBASE_PROJECT_ID && process.env.FIREBASE_PROJECT_ID.trim()) {
    return process.env.FIREBASE_PROJECT_ID.trim();
  }
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8')) as { projectId?: string };
      if (parsed.projectId) return parsed.projectId;
    }
  } catch {
    // fall through
  }
  return 'ordinal-envelope-jggh3';
}

export const FIREBASE_PROJECT_ID = loadFirebaseProjectId();

export interface AuthenticatedContext {
  user: UserProfile;
  authMode: 'firebase_verified' | 'demo_isolated';
  tokenId: string;
  emailVerified: boolean;
}

interface CertCache {
  certs: Record<string, string>;
  expiresAtMs: number;
}

let googleCertCache: CertCache | null = null;
const revokedTokenIds = new Set<string>();

function getDemoSigningSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16) {
    return process.env.SESSION_SECRET.trim();
  }
  if (!globalThis.__frostlineDemoSecret) {
    globalThis.__frostlineDemoSecret = crypto.randomBytes(32).toString('hex');
  }
  return globalThis.__frostlineDemoSecret as string;
}

declare global {
  // eslint-disable-next-line no-var
  var __frostlineDemoSecret: string | undefined;
}

export function isDemoAuthAllowed(): boolean {
  if (process.env.ALLOW_DEMO_AUTH === 'false') {
    return false;
  }
  return true;
}

function base64UrlDecode(segment: string): Buffer {
  const padLen = (4 - (segment.length % 4)) % 4;
  const padded = segment.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(padLen);
  return Buffer.from(padded, 'base64');
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

async function fetchGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (googleCertCache && googleCertCache.expiresAtMs > now) {
    return googleCertCache.certs;
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(GOOGLE_CERTS_URL, { signal: controller.signal });
    if (!res.ok) {
      throw new Error(`Failed to fetch Firebase public certificates (HTTP ${res.status})`);
    }
    const certs = (await res.json()) as Record<string, string>;
    const cacheControl = res.headers.get('cache-control') || '';
    const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
    const maxAgeSec = maxAgeMatch ? Math.min(21600, Math.max(60, Number(maxAgeMatch[1]))) : 3600;
    googleCertCache = {
      certs,
      expiresAtMs: now + maxAgeSec * 1000,
    };
    return certs;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Cryptographically verifies a genuine Firebase Authentication ID token (RS256)
 * against Google's official X.509 certificates without requiring IAM/service-account credentials.
 */
export async function verifyFirebaseIdToken(
  token: string,
  lookupPersistedRole?: (uid: string, email: string) => UserRole | null
): Promise<AuthenticatedContext | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  try {
    const header = JSON.parse(base64UrlDecode(parts[0]).toString('utf8')) as {
      alg?: string;
      kid?: string;
    };
    if (header.alg !== 'RS256' || !header.kid) {
      return null;
    }

    const payload = JSON.parse(base64UrlDecode(parts[1]).toString('utf8')) as {
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      iat?: number;
      auth_time?: number;
      email?: string;
      email_verified?: boolean;
      name?: string;
    };

    const nowSec = Math.floor(Date.now() / 1000);
    const expectedIss = `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`;
    if (
      payload.aud !== FIREBASE_PROJECT_ID ||
      payload.iss !== expectedIss ||
      typeof payload.sub !== 'string' ||
      payload.sub.length === 0 ||
      payload.sub.length > 128 ||
      typeof payload.exp !== 'number' ||
      payload.exp <= nowSec ||
      typeof payload.iat !== 'number' ||
      payload.iat > nowSec + 300
    ) {
      return null;
    }

    const certs = await fetchGooglePublicCerts();
    const certPem = certs[header.kid];
    if (!certPem) {
      return null;
    }

    const signingInput = `${parts[0]}.${parts[1]}`;
    const signature = base64UrlDecode(parts[2]);
    const isValidSig = crypto.verify(
      'RSA-SHA256',
      Buffer.from(signingInput, 'utf8'),
      certPem,
      signature
    );

    if (!isValidSig) {
      return null;
    }

    const email = (payload.email || '').toLowerCase();
    const emailVerified = Boolean(payload.email_verified);
    let role: UserRole = 'Citizen';
    if (email === BOOTSTRAPPED_ADMIN_EMAIL && emailVerified) {
      role = 'Administrator';
    } else if (lookupPersistedRole) {
      const storedRole = lookupPersistedRole(payload.sub, email);
      if (storedRole) {
        role = storedRole;
      }
    }

    const tokenId = `fb:${payload.sub}:${payload.iat}`;
    if (revokedTokenIds.has(tokenId)) {
      return null;
    }

    return {
      authMode: 'firebase_verified',
      tokenId,
      emailVerified,
      user: {
        id: payload.sub,
        name: payload.name || (email ? email.split('@')[0] : 'Verified Operator'),
        email: email || 'verified@frostline.org',
        role,
        badgeOrOrg:
          role === 'Administrator'
            ? 'Verified Frostline Administrator'
            : `Verified Firebase Account (${role})`,
        district: 'Minneapolis Metro Sector',
        authMode: 'firebase_verified',
      },
    };
  } catch (err) {
    logStructured('WARN', 'firebase_token_verify_failed', {
      reason: err instanceof Error ? err.message : 'invalid_token',
    });
    return null;
  }
}

/**
 * Issues an isolated, short-lived, revocable Demo Role token (HS256) strictly tagged as demo_isolated.
 */
export function issueDemoSessionToken(role: UserRole): { token: string; context: AuthenticatedContext } {
  const jti = crypto.randomUUID();
  const nowSec = Math.floor(Date.now() / 1000);
  const headerB64 = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'DEMO-JWT' }));
  const payloadB64 = base64UrlEncode(
    JSON.stringify({
      sub: DEMO_USERS[role].id,
      role,
      mode: 'demo_isolated',
      jti,
      iat: nowSec,
      exp: nowSec + DEMO_TOKEN_TTL_SECONDS,
    })
  );
  const sig = crypto
    .createHmac('sha256', getDemoSigningSecret())
    .update(`${headerB64}.${payloadB64}`)
    .digest('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');

  const user: UserProfile = {
    ...DEMO_USERS[role],
    authMode: 'demo_isolated',
  };

  return {
    token: `${headerB64}.${payloadB64}.${sig}`,
    context: {
      user,
      authMode: 'demo_isolated',
      tokenId: jti,
      emailVerified: false,
    },
  };
}

export function verifyDemoSessionToken(token: string): AuthenticatedContext | null {
  if (!isDemoAuthAllowed()) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  try {
    const header = JSON.parse(base64UrlDecode(parts[0]).toString('utf8')) as {
      alg?: string;
      typ?: string;
    };
    if (header.alg !== 'HS256' || header.typ !== 'DEMO-JWT') {
      return null;
    }

    const expectedSig = crypto
      .createHmac('sha256', getDemoSigningSecret())
      .update(`${parts[0]}.${parts[1]}`)
      .digest('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/g, '');

    const actualBuf = Buffer.from(parts[2], 'utf8');
    const expectedBuf = Buffer.from(expectedSig, 'utf8');
    if (actualBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(actualBuf, expectedBuf)) {
      return null;
    }

    const payload = JSON.parse(base64UrlDecode(parts[1]).toString('utf8')) as {
      role?: UserRole;
      mode?: string;
      jti?: string;
      exp?: number;
    };

    const nowSec = Math.floor(Date.now() / 1000);
    if (
      payload.mode !== 'demo_isolated' ||
      !payload.role ||
      !DEMO_USERS[payload.role] ||
      !payload.jti ||
      revokedTokenIds.has(payload.jti) ||
      typeof payload.exp !== 'number' ||
      payload.exp <= nowSec
    ) {
      return null;
    }

    return {
      authMode: 'demo_isolated',
      tokenId: payload.jti,
      emailVerified: false,
      user: {
        ...DEMO_USERS[payload.role],
        authMode: 'demo_isolated',
      },
    };
  } catch {
    return null;
  }
}

export function revokeSessionTokenId(tokenId: string): void {
  revokedTokenIds.add(tokenId);
  if (revokedTokenIds.size > 10000) {
    const first = revokedTokenIds.values().next().value;
    if (first) revokedTokenIds.delete(first);
  }
}

export function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token.length > 0) return token;
  }
  // EventSource cannot set Authorization headers; permit token query param ONLY for GET /api/stream
  if (req.method === 'GET' && req.path === '/api/stream' && typeof req.query.token === 'string') {
    const qToken = req.query.token.trim();
    if (qToken.length > 0) return qToken;
  }
  return null;
}

export async function resolveAuthContext(
  token: string | null,
  lookupPersistedRole?: (uid: string, email: string) => UserRole | null
): Promise<AuthenticatedContext | null> {
  if (!token) return null;
  // First attempt isolated demo token (fast synchronous HMAC check); if not a DEMO-JWT, verify RS256 Firebase ID Token.
  const demoCtx = verifyDemoSessionToken(token);
  if (demoCtx) return demoCtx;
  return verifyFirebaseIdToken(token, lookupPersistedRole);
}

export async function authenticateWebSocketUpgrade(
  request: http.IncomingMessage,
  lookupPersistedRole?: (uid: string, email: string) => UserRole | null
): Promise<AuthenticatedContext | null> {
  const url = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
  const headerAuth = request.headers.authorization;
  let token: string | null = null;
  if (typeof headerAuth === 'string' && headerAuth.startsWith('Bearer ')) {
    token = headerAuth.slice(7).trim();
  } else if (url.searchParams.get('token')) {
    token = url.searchParams.get('token')?.trim() || null;
  }
  return resolveAuthContext(token, lookupPersistedRole);
}

export type AuthedRequest = Request & {
  authContext?: AuthenticatedContext | null;
  user?: UserProfile;
  requestId?: string;
};

export function createAuthMiddleware(
  lookupPersistedRole?: (uid: string, email: string) => UserRole | null
) {
  const attachOptionalAuth = async (
    req: Request,
    _res: Response,
    next: NextFunction
  ): Promise<void> => {
    const token = extractBearerToken(req);
    const ctx = await resolveAuthContext(token, lookupPersistedRole);
    (req as AuthedRequest).authContext = ctx;
    (req as AuthedRequest).user = ctx?.user;
    next();
  };

  const requireAuth = (req: Request, res: Response, next: NextFunction): void => {
    const ctx = (req as AuthedRequest).authContext;
    if (!ctx) {
      res.status(401).json({
        error: 'Authentication required. Sign in with Firebase or establish an authorized session token.',
      });
      return;
    }
    next();
  };

  const requireRoles = (...allowedRoles: UserRole[]) => {
    return (req: Request, res: Response, next: NextFunction): void => {
      const ctx = (req as AuthedRequest).authContext;
      if (!ctx) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      if (!allowedRoles.includes(ctx.user.role)) {
        res.status(403).json({
          error: `Authorization denied. Required role: ${allowedRoles.join(' or ')}. Active role: ${ctx.user.role}.`,
        });
        return;
      }
      next();
    };
  };

  return { attachOptionalAuth, requireAuth, requireRoles };
}
