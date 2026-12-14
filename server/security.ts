import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export interface RateLimitConfig {
  windowMs: number;
  maxRequests: number;
  bucketName: string;
}

interface RateBucketEntry {
  timestamps: number[];
}

export interface RequestMetricsSnapshot {
  startedAt: string;
  totalRequests: number;
  totalErrors: number;
  aiRequests: number;
  rateLimitedCount: number;
  averageLatencyMs: number;
}

export class SlidingWindowRateLimiter {
  private readonly buckets = new Map<string, RateBucketEntry>();
  private readonly maxRequests: number;
  private readonly windowMs: number;
  private readonly bucketName: string;
  private hitCount = 0;

  constructor(config: RateLimitConfig) {
    this.windowMs = config.windowMs;
    this.maxRequests = config.maxRequests;
    this.bucketName = config.bucketName;
  }

  public check(key: string): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
    const now = Date.now();
    const cutoff = now - this.windowMs;
    const compositeKey = `${this.bucketName}:${key}`;
    const entry = this.buckets.get(compositeKey) || { timestamps: [] };
    entry.timestamps = entry.timestamps.filter((t) => t > cutoff);

    if (entry.timestamps.length >= this.maxRequests) {
      this.hitCount += 1;
      const oldest = entry.timestamps[0] || now;
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + this.windowMs - now) / 1000));
      this.buckets.set(compositeKey, entry);
      return { allowed: false, remaining: 0, retryAfterSeconds };
    }

    entry.timestamps.push(now);
    this.buckets.set(compositeKey, entry);

    // Opportunistic memory cleanup
    if (this.buckets.size > 5000) {
      for (const [k, v] of this.buckets.entries()) {
        if (v.timestamps.length === 0 || v.timestamps[v.timestamps.length - 1] <= cutoff) {
          this.buckets.delete(k);
        }
      }
    }

    return {
      allowed: true,
      remaining: Math.max(0, this.maxRequests - entry.timestamps.length),
      retryAfterSeconds: 0,
    };
  }

  public getBlockedCount(): number {
    return this.hitCount;
  }

  public middleware() {
    return (req: Request, res: Response, next: NextFunction): void => {
      const clientKey = extractClientKey(req);
      const result = this.check(clientKey);
      res.setHeader('X-RateLimit-Limit', String(this.maxRequests));
      res.setHeader('X-RateLimit-Remaining', String(result.remaining));
      if (!result.allowed) {
        res.setHeader('Retry-After', String(result.retryAfterSeconds));
        res.status(429).json({
          error: `Rate limit exceeded for ${this.bucketName}. Retry in ${result.retryAfterSeconds}s.`,
          retryAfterSeconds: result.retryAfterSeconds,
        });
        return;
      }
      next();
    };
  }
}

export function extractClientKey(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  const firstIp =
    typeof forwarded === 'string'
      ? forwarded.split(',')[0]?.trim()
      : Array.isArray(forwarded)
      ? forwarded[0]?.trim()
      : undefined;
  return firstIp || req.ip || req.socket?.remoteAddress || 'unknown-client';
}

const REDACTED_KEYS = new Set([
  'authorization',
  'token',
  'apikey',
  'api_key',
  'gemini_api_key',
  'secret',
  'password',
  'filedata',
  'audiodata',
]);

export function redactSensitiveFields(input: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input)) {
    if (REDACTED_KEYS.has(k.toLowerCase())) {
      out[k] = '[REDACTED]';
    } else if (typeof v === 'string' && v.length > 300) {
      out[k] = `${v.slice(0, 120)}...[truncated:${v.length}]`;
    } else {
      out[k] = v;
    }
  }
  return out;
}

export function logStructured(
  level: 'INFO' | 'WARN' | 'ERROR',
  event: string,
  meta: Record<string, unknown> = {}
): void {
  if (process.env.FROSTLINE_SILENT_LOGS === '1') return;
  const payload = {
    severity: level,
    timestamp: new Date().toISOString(),
    event,
    ...redactSensitiveFields(meta),
  };
  const line = JSON.stringify(payload);
  if (level === 'ERROR') {
    console.error(line);
  } else {
    console.log(line);
  }
}

export function createMetricsTracker() {
  const startedAt = new Date().toISOString();
  let totalRequests = 0;
  let totalErrors = 0;
  let aiRequests = 0;
  let rateLimitedCount = 0;
  let totalLatencyMs = 0;

  const middleware = (req: Request, res: Response, next: NextFunction): void => {
    const requestId =
      typeof req.headers['x-request-id'] === 'string' && req.headers['x-request-id'].trim()
        ? req.headers['x-request-id'].trim().slice(0, 64)
        : crypto.randomUUID();

    (req as Request & { requestId?: string }).requestId = requestId;
    res.setHeader('X-Request-Id', requestId);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), geolocation=(self)');

    const start = Date.now();
    res.on('finish', () => {
      const durationMs = Date.now() - start;
      totalRequests += 1;
      totalLatencyMs += durationMs;
      if (
        req.path.startsWith('/api/frostai') ||
        req.path.startsWith('/api/decisions') ||
        req.path.startsWith('/api/docs') ||
        req.path.startsWith('/api/audio') ||
        req.path.startsWith('/api/embeddings')
      ) {
        aiRequests += 1;
      }
      if (res.statusCode === 429) {
        rateLimitedCount += 1;
      }
      if (res.statusCode >= 500) {
        totalErrors += 1;
      }
      if (req.path.startsWith('/api/')) {
        logStructured(res.statusCode >= 500 ? 'ERROR' : 'INFO', 'http_request', {
          requestId,
          method: req.method,
          path: req.path,
          statusCode: res.statusCode,
          durationMs,
        });
      }
    });
    next();
  };

  const getSnapshot = (): RequestMetricsSnapshot => ({
    startedAt,
    totalRequests,
    totalErrors,
    aiRequests,
    rateLimitedCount,
    averageLatencyMs: totalRequests > 0 ? Math.round((totalLatencyMs / totalRequests) * 10) / 10 : 0,
  });

  return { middleware, getSnapshot };
}

export function validateCoordinates(
  rawLat: unknown,
  rawLng: unknown
): { valid: true; lat: number; lng: number } | { valid: false; error: string } {
  const lat = Number(rawLat);
  const lng = Number(rawLng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return { valid: false, error: 'Coordinates must be finite values within lat [-90, 90] and lng [-180, 180].' };
  }
  return { valid: true, lat, lng };
}

export const ALLOWED_DOCUMENT_MIME_TYPES = new Set([
  'application/pdf',
  'text/plain',
  'text/csv',
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
]);

export const ALLOWED_AUDIO_MIME_TYPES = new Set([
  'audio/webm',
  'audio/wav',
  'audio/x-wav',
  'audio/mpeg',
  'audio/mp3',
  'audio/mp4',
  'audio/ogg',
  'audio/flac',
]);

export function estimateBase64ByteLength(base64: string): number {
  const cleaned = base64.replace(/\s+/g, '');
  if (!cleaned) return 0;
  const padding = cleaned.endsWith('==') ? 2 : cleaned.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((cleaned.length * 3) / 4) - padding);
}
