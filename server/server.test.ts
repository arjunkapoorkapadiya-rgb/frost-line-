import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { createFrostlineApp } from './app.ts';
import { buildDecisionsCreatePayload, parseDecisionsApiResponse } from './aiServices.ts';
import { FrostlineRepository } from './persistence.ts';

async function startTestServer(
  dataDir: string,
  overrides: { aiRateLimitPerMin?: number; mutationRateLimitPerMin?: number } = {}
) {
  const instance = await createFrostlineApp({
    dataDir,
    isProduction: false,
    enableFrontend: false,
    aiRateLimitPerMin: overrides.aiRateLimitPerMin ?? 30,
    mutationRateLimitPerMin: overrides.mutationRateLimitPerMin ?? 120,
  });
  await new Promise<void>((resolve) => {
    instance.httpServer.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = instance.httpServer.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return {
    baseUrl,
    port: addr.port,
    close: () => instance.close(),
  };
}

async function getDemoToken(baseUrl: string, role: 'Citizen' | 'Volunteer' | 'Responder' | 'Administrator'): Promise<string> {
  const res = await fetch(`${baseUrl}/api/auth/demo-login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ role }),
  });
  assert.equal(res.status, 200);
  const data = (await res.json()) as { token: string };
  assert.ok(data.token);
  return data.token;
}

describe('Frostline Server Integration, Persistence, Security, RBAC, SSE & Honest AI Suite', () => {
  test('Health, readiness, and live system verification endpoints return 200 with SHA-256 check', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'frostline-test-health-'));
    const srv = await startTestServer(tmpDir);
    try {
      const health = await fetch(`${srv.baseUrl}/api/healthz`);
      assert.equal(health.status, 200);
      assert.ok(health.headers.get('x-request-id'));
      assert.equal(health.headers.get('x-content-type-options'), 'nosniff');

      const ready = await fetch(`${srv.baseUrl}/api/readyz`);
      assert.equal(ready.status, 200);
      const readyJson = (await ready.json()) as { ready: boolean; auditChainValid: boolean };
      assert.equal(readyJson.ready, true);
      assert.equal(readyJson.auditChainValid, true);

      const sysVerify = await fetch(`${srv.baseUrl}/api/system/verify`);
      assert.equal(sysVerify.status, 200);
      const sysJson = (await sysVerify.json()) as { checks: Array<{ id: string; passed: boolean }> };
      assert.ok(sysJson.checks.every((c) => c.passed));
      assert.ok(sysJson.checks.some((c) => c.id === 'sha256_audit' && c.passed));
    } finally {
      await srv.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test('Durable persistence survives full server restart with intact SHA-256 audit chain', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'frostline-test-persist-'));
    let createdIncidentId = '';

    // Session 1: Create incident
    const srv1 = await startTestServer(tmpDir);
    try {
      const citizenToken = await getDemoToken(srv1.baseUrl, 'Citizen');
      const res = await fetch(`${srv1.baseUrl}/api/incidents`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${citizenToken}`,
          'X-Idempotency-Key': 'idem-persist-check-001',
        },
        body: JSON.stringify({
          category: 'Power outages',
          title: 'Substation ice arc near 3400 Lyndale',
          description: 'Multiple transformers sparking in sleet storm across two blocks.',
          locationName: '3412 Lyndale Ave N',
          lat: 45.016,
          lng: -93.288,
          severity: 'High',
        }),
      });
      assert.equal(res.status, 201);
      const body = (await res.json()) as { incident: { id: string; locationName: string } };
      createdIncidentId = body.incident.id;
      assert.ok(createdIncidentId.startsWith('FG-INC-'));
      // Verify 100-block privacy masking happened on server
      assert.ok(body.incident.locationName.includes('3400-Block'));
    } finally {
      await srv1.close();
    }

    // Session 2: Boot fresh server against same dataDir
    const srv2 = await startTestServer(tmpDir);
    try {
      const adminToken = await getDemoToken(srv2.baseUrl, 'Administrator');
      const stateRes = await fetch(`${srv2.baseUrl}/api/state`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(stateRes.status, 200);
      const state = (await stateRes.json()) as {
        incidents: Array<{ id: string; title: string }>;
      };
      assert.ok(
        state.incidents.some((inc) => inc.id === createdIncidentId),
        'Incident created before restart must persist after restart'
      );
      const auditVerify = (await (await fetch(`${srv2.baseUrl}/api/audit/verify`)).json()) as {
        valid: boolean;
        verifiedCount: number;
      };
      assert.equal(auditVerify.valid, true);
      assert.ok(auditVerify.verifiedCount >= 4);
    } finally {
      await srv2.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test('Role-scoped privacy redacts sensitive data from anonymous/citizen and enforces strict RBAC + revocation', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'frostline-test-rbac-'));
    const srv = await startTestServer(tmpDir);
    try {
      // Anonymous GET /api/state must redact sensitive records
      const anonState = (await (await fetch(`${srv.baseUrl}/api/state`)).json()) as {
        medicalLifelines: unknown[];
        ics213Requests: unknown[];
        auditLogs: unknown[];
      };
      assert.equal(anonState.medicalLifelines.length, 0);
      assert.equal(anonState.ics213Requests.length, 0);
      assert.equal(anonState.auditLogs.length, 0);

      const citizenToken = await getDemoToken(srv.baseUrl, 'Citizen');
      const responderToken = await getDemoToken(srv.baseUrl, 'Responder');
      const adminToken = await getDemoToken(srv.baseUrl, 'Administrator');

      // Responder sees medicalLifelines and ics213Requests, but NOT auditLogs
      const respState = (await (
        await fetch(`${srv.baseUrl}/api/state`, {
          headers: { Authorization: `Bearer ${responderToken}` },
        })
      ).json()) as {
        medicalLifelines: unknown[];
        ics213Requests: unknown[];
        auditLogs: unknown[];
      };
      assert.ok(respState.medicalLifelines.length > 0);
      assert.ok(respState.ics213Requests.length > 0);
      assert.equal(respState.auditLogs.length, 0);

      // Admin sees auditLogs
      const adminState = (await (
        await fetch(`${srv.baseUrl}/api/state`, {
          headers: { Authorization: `Bearer ${adminToken}` },
        })
      ).json()) as { auditLogs: unknown[] };
      assert.ok(adminState.auditLogs.length > 0);

      // Citizen blocked from responder/admin endpoints -> 403
      const blockedManage = await fetch(`${srv.baseUrl}/api/incidents/FG-INC-1042/manage`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${citizenToken}`,
        },
        body: JSON.stringify({ status: 'Verified', verifiedByResponder: true }),
      });
      assert.equal(blockedManage.status, 403);

      const blockedPlow = await fetch(`${srv.baseUrl}/api/plow-corridors/PLOW-101/sweep`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${citizenToken}` },
      });
      assert.equal(blockedPlow.status, 403);

      const blockedTriage = await fetch(`${srv.baseUrl}/api/decisions/triage`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${citizenToken}`,
        },
        body: JSON.stringify({ incidentId: 'FG-INC-1042' }),
      });
      assert.equal(blockedTriage.status, 403);

      // Responder blocked from Admin-only broadcast and demo reset -> 403
      const blockedBroadcast = await fetch(`${srv.baseUrl}/api/admin/broadcast`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${responderToken}`,
        },
        body: JSON.stringify({ title: 'Unauthorized alert', body: 'Should be rejected by RBAC.' }),
      });
      assert.equal(blockedBroadcast.status, 403);

      const blockedReset = await fetch(`${srv.baseUrl}/api/admin/reset-demo`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${responderToken}` },
      });
      assert.equal(blockedReset.status, 403);

      // Logout revokes token -> subsequent authenticated call returns 401
      const logoutRes = await fetch(`${srv.baseUrl}/api/auth/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${citizenToken}` },
      });
      assert.equal(logoutRes.status, 200);

      const afterLogout = await fetch(`${srv.baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${citizenToken}` },
      });
      assert.equal(afterLogout.status, 401);
    } finally {
      await srv.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test('Idempotency key deduplicates retries and rate limiter enforces 429', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'frostline-test-idem-'));
    const srv = await startTestServer(tmpDir, { aiRateLimitPerMin: 2 });
    try {
      const token = await getDemoToken(srv.baseUrl, 'Citizen');
      const payload = {
        category: 'Road closures / black ice',
        title: 'Black ice pileup on Cedar Bridge',
        description: 'Three vehicles slid into snowbank blocking northbound lane.',
        locationName: 'Cedar Ave Bridge',
        lat: 44.972,
        lng: -93.247,
        severity: 'High',
      };

      const first = await fetch(`${srv.baseUrl}/api/incidents`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          'X-Idempotency-Key': 'offline-sync-key-12345',
        },
        body: JSON.stringify(payload),
      });
      assert.equal(first.status, 201);
      const firstBody = (await first.json()) as { incident: { id: string } };

      const second = await fetch(`${srv.baseUrl}/api/incidents`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          'X-Idempotency-Key': 'offline-sync-key-12345',
        },
        body: JSON.stringify(payload),
      });
      assert.equal(second.status, 201);
      assert.equal(second.headers.get('x-idempotent-replay'), 'true');
      const secondBody = (await second.json()) as { incident: { id: string } };
      assert.equal(secondBody.incident.id, firstBody.incident.id);

      // Verify rate limiting on AI endpoint (limit = 2/min)
      const r1 = await fetch(`${srv.baseUrl}/api/docs/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ fileName: 'empty.pdf', mimeType: 'application/pdf', fileData: '' }),
      });
      assert.equal(r1.status, 400);
      const r2 = await fetch(`${srv.baseUrl}/api/docs/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ fileName: 'empty.pdf', mimeType: 'application/pdf', fileData: '' }),
      });
      assert.equal(r2.status, 400);
      const r3 = await fetch(`${srv.baseUrl}/api/docs/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ fileName: 'empty.pdf', mimeType: 'application/pdf', fileData: '' }),
      });
      assert.equal(r3.status, 429);
      assert.ok(r3.headers.get('retry-after'));
    } finally {
      await srv.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test('Two concurrent SSE clients receive live state_sync update when an incident is submitted', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'frostline-test-sse-'));
    const srv = await startTestServer(tmpDir);
    const openRequests: http.ClientRequest[] = [];
    try {
      const citizenToken = await getDemoToken(srv.baseUrl, 'Citizen');

      const openSseClient = () =>
        new Promise<{
          waitForEvent: (predicate: (chunk: string) => boolean) => Promise<string>;
          close: () => void;
        }>((resolve, reject) => {
          const req = http.get(
            `${srv.baseUrl}/api/stream?token=${encodeURIComponent(citizenToken)}`,
            (res) => {
              assert.equal(res.statusCode, 200);
              assert.ok(String(res.headers['content-type']).includes('text/event-stream'));
              let buffer = '';
              const waiters: Array<{
                predicate: (buf: string) => boolean;
                resolve: (buf: string) => void;
              }> = [];
              res.setEncoding('utf8');
              res.on('data', (chunk: string) => {
                buffer += chunk;
                for (let i = waiters.length - 1; i >= 0; i--) {
                  if (waiters[i].predicate(buffer)) {
                    const w = waiters.splice(i, 1)[0];
                    w.resolve(buffer);
                  }
                }
              });
              resolve({
                waitForEvent: (predicate) =>
                  new Promise<string>((resWait, rejWait) => {
                    if (predicate(buffer)) return resWait(buffer);
                    const timer = setTimeout(() => rejWait(new Error('SSE event timeout')), 5000);
                    waiters.push({
                      predicate,
                      resolve: (b) => {
                        clearTimeout(timer);
                        resWait(b);
                      },
                    });
                  }),
                close: () => {
                  res.destroy();
                  req.destroy();
                },
              });
            }
          );
          req.on('error', reject);
          openRequests.push(req);
        });

      const clientA = await openSseClient();
      const clientB = await openSseClient();

      // Both clients should receive initial connected snapshot
      await Promise.all([
        clientA.waitForEvent((b) => b.includes('event: state_sync') && b.includes('CONNECTED')),
        clientB.waitForEvent((b) => b.includes('event: state_sync') && b.includes('CONNECTED')),
      ]);

      // Submit new incident
      const uniqueTitle = 'SSE Live Sync Verification Incident 991';
      const postRes = await fetch(`${srv.baseUrl}/api/incidents`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${citizenToken}`,
        },
        body: JSON.stringify({
          category: 'People requiring assistance',
          title: uniqueTitle,
          description: 'Verifying real-time multi-client SSE broadcast delivery.',
          locationName: 'North Commons Park',
          lat: 45.0,
          lng: -93.29,
          severity: 'Critical',
        }),
      });
      assert.equal(postRes.status, 201);

      const [bufA, bufB] = await Promise.all([
        clientA.waitForEvent((b) => b.includes(uniqueTitle)),
        clientB.waitForEvent((b) => b.includes(uniqueTitle)),
      ]);
      assert.ok(bufA.includes('NEW_INCIDENT'));
      assert.ok(bufB.includes('NEW_INCIDENT'));

      clientA.close();
      clientB.close();
    } finally {
      openRequests.forEach((r) => r.destroy());
      await srv.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test('Honest AI errors reject empty uploads without fabrication & Decisions fallback marks non-calibrated', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'frostline-test-ai-'));
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    const srv = await startTestServer(tmpDir);
    try {
      const responderToken = await getDemoToken(srv.baseUrl, 'Responder');

      // Empty document upload -> 400 (never fabricated Feeder 7B summary)
      const docRes = await fetch(`${srv.baseUrl}/api/docs/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${responderToken}` },
        body: JSON.stringify({ fileName: 'brief.pdf', mimeType: 'application/pdf', fileData: '' }),
      });
      assert.equal(docRes.status, 400);
      const docText = await docRes.text();
      assert.ok(!docText.includes('Feeder 7B'));

      // Empty audio upload -> 400 (never fabricated Hennepin Bridge transcript)
      const audioRes = await fetch(`${srv.baseUrl}/api/audio/transcribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${responderToken}` },
        body: JSON.stringify({ mimeType: 'audio/webm', audioData: '' }),
      });
      assert.equal(audioRes.status, 400);
      const audioText = await audioRes.text();
      assert.ok(!audioText.includes('Hennepin'));

      // Decisions API without GEMINI_API_KEY returns honest non-calibrated rule-based triage
      const triageRes = await fetch(`${srv.baseUrl}/api/decisions/triage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${responderToken}` },
        body: JSON.stringify({ incidentId: 'FG-INC-1042' }),
      });
      assert.equal(triageRes.status, 200);
      const triage = (await triageRes.json()) as {
        method: string;
        isCalibratedProbability: boolean;
        lifeSafetyEscalation: { pYes: number | null };
      };
      assert.equal(triage.method, 'rule_based_triage');
      assert.equal(triage.isCalibratedProbability, false);
      assert.equal(triage.lifeSafetyEscalation.pYes, null);

      // Deterministic resource matching works independently of AI
      const matchRes = await fetch(
        `${srv.baseUrl}/api/resources/match?lat=45.0065&lng=-93.2882&accessible=true`
      );
      assert.equal(matchRes.status, 200);
      const matchData = (await matchRes.json()) as { matches: Array<{ eligibilityPassed: boolean }> };
      assert.ok(matchData.matches.length > 0);
      assert.equal(matchData.matches[0].eligibilityPassed, true);
    } finally {
      if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
      await srv.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test('Unauthenticated WebSocket upgrade is rejected with 401 and Admin reset preserves user incidents', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'frostline-test-ws-'));
    const srv = await startTestServer(tmpDir);
    try {
      // Unauthenticated WS upgrade must return 401
      const upgradeStatus = await new Promise<number>((resolve, reject) => {
        const req = http.request({
          host: '127.0.0.1',
          port: srv.port,
          path: '/ws/live-translate',
          headers: {
            Connection: 'Upgrade',
            Upgrade: 'websocket',
            'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==',
            'Sec-WebSocket-Version': '13',
          },
        });
        req.on('response', (res) => {
          res.resume();
          resolve(res.statusCode ?? 0);
        });
        req.on('upgrade', () => resolve(101));
        req.on('error', reject);
        req.end();
      });
      assert.equal(upgradeStatus, 401);

      // Create a user-submitted incident then run admin reset-demo
      const citizenToken = await getDemoToken(srv.baseUrl, 'Citizen');
      const adminToken = await getDemoToken(srv.baseUrl, 'Administrator');

      const postRes = await fetch(`${srv.baseUrl}/api/incidents`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${citizenToken}` },
        body: JSON.stringify({
          category: 'Damaged infrastructure',
          title: 'User-Submitted Oak Limb on Power Drop',
          description: 'Must survive admin demo reset because it is user-submitted.',
          locationName: '1800 Block Lowry Ave N',
          lat: 45.012,
          lng: -93.292,
          severity: 'High',
        }),
      });
      assert.equal(postRes.status, 201);
      const { incident } = (await postRes.json()) as { incident: { id: string } };

      const resetRes = await fetch(`${srv.baseUrl}/api/admin/reset-demo`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(resetRes.status, 200);

      const state = (await (
        await fetch(`${srv.baseUrl}/api/state`, {
          headers: { Authorization: `Bearer ${adminToken}` },
        })
      ).json()) as { incidents: Array<{ id: string }> };

      assert.ok(
        state.incidents.some((i) => i.id === incident.id),
        'User-submitted incident must be preserved across demo reset'
      );
    } finally {
      await srv.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test('Gemini Decisions API payload & response parser strictly match v1beta schema (noul, choice, score)', () => {
    const payload = buildDecisionsCreatePayload({
      title: 'Oxygen concentrator battery low during outage',
      category: 'Power outages',
      description: 'Substation feeder down at -12F; household medical battery has 2h left.',
      locationName: '2400-Block Emerson Ave N',
      pavementTempF: -12,
    });

    assert.equal(payload.model, 'gemini-decision-1');
    assert.equal(payload.questions.life_safety_escalation.type, 'noul');
    assert.ok(payload.questions.life_safety_escalation.instructions.length > 20);
    assert.equal(payload.questions.dispatch_unit.type, 'choice');
    assert.ok(typeof payload.questions.dispatch_unit.criteria.medical_warming_unit === 'string');
    assert.equal(payload.questions.severity_rubric.type, 'score');
    assert.equal(payload.questions.severity_rubric.criteria.length, 5);

    const parsed = parseDecisionsApiResponse({
      answers: {
        life_safety_escalation: { type: 'noul', noul: 0.94, confidence: 0.94 },
        dispatch_unit: {
          type: 'choice',
          choice: 'medical_warming_unit',
          confidence: 0.88,
          probabilities: {
            medical_warming_unit: 0.88,
            utility_line_crew: 0.1,
            plow_brine_rig: 0.01,
            volunteer_welfare_check: 0.01,
          },
        },
        severity_rubric: {
          type: 'score',
          score: 3.85,
          confidence: 0.86,
          probabilities: { '0': 0.0, '1': 0.01, '2': 0.02, '3': 0.11, '4': 0.86 },
        },
      },
    });

    assert.equal(parsed.method, 'gemini_decisions_api');
    assert.equal(parsed.isCalibratedProbability, true);
    assert.equal(parsed.lifeSafetyEscalation.answer, 'yes');
    assert.equal(parsed.lifeSafetyEscalation.pYes, 0.94);
    assert.equal(parsed.lifeSafetyEscalation.pNo, 0.06);
    assert.equal(parsed.dispatchRouting.recommendedUnit, 'Mobile Medical Warming Unit');
    assert.equal(parsed.dispatchRouting.probabilities?.['Mobile Medical Warming Unit'], 0.88);
    assert.equal(parsed.severityRubric.mostLikelyScore, 4);
    assert.equal(parsed.severityRubric.expectedScore, 3.85);

    assert.throws(() => parseDecisionsApiResponse({ answers: {} }), /Malformed Decisions API response/);
  });

  test('Full incident lifecycle enforces state transitions, unit conflict prevention, and resolved lock', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'frostline-test-workflow-'));
    const srv = await startTestServer(tmpDir);
    try {
      const citizenToken = await getDemoToken(srv.baseUrl, 'Citizen');
      const responderToken = await getDemoToken(srv.baseUrl, 'Responder');
      const adminToken = await getDemoToken(srv.baseUrl, 'Administrator');

      // 1. Citizen submits two incidents
      const createInc = async (title: string) => {
        const res = await fetch(`${srv.baseUrl}/api/incidents`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${citizenToken}` },
          body: JSON.stringify({
            category: 'Snow-covered or blocked roads',
            title,
            description: 'Heavy wind-packed snowdrift blocking intersection approaches.',
            locationName: 'Penn Ave N & Lowry',
            lat: 45.013,
            lng: -93.308,
            severity: 'High',
          }),
        });
        assert.equal(res.status, 201);
        return ((await res.json()) as { incident: { id: string } }).incident.id;
      };

      const inc1 = await createInc('Workflow Incident Alpha');
      const inc2 = await createInc('Workflow Incident Beta');

      // 2. Responder cannot skip unverified Submitted -> In progress (409)
      const skipRes = await fetch(`${srv.baseUrl}/api/incidents/${inc1}/manage`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${responderToken}` },
        body: JSON.stringify({ status: 'In progress', verified: false }),
      });
      assert.equal(skipRes.status, 409);

      // 3. Responder verifies inc1 & inc2
      const verify1 = await fetch(`${srv.baseUrl}/api/incidents/${inc1}/manage`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${responderToken}` },
        body: JSON.stringify({ status: 'Verified', verified: true }),
      });
      assert.equal(verify1.status, 200);
      const verify2 = await fetch(`${srv.baseUrl}/api/incidents/${inc2}/manage`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${responderToken}` },
        body: JSON.stringify({ status: 'Verified', verified: true }),
      });
      assert.equal(verify2.status, 200);

      // 4. Assign North Rescue 4 to inc1 (In progress)
      const assign1 = await fetch(`${srv.baseUrl}/api/incidents/${inc1}/manage`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${responderToken}` },
        body: JSON.stringify({ status: 'In progress', assignedTeam: 'North Rescue 4' }),
      });
      assert.equal(assign1.status, 200);

      // 5. Double-assigning North Rescue 4 to inc2 without forceOverride returns 409 conflict
      const conflictAssign = await fetch(`${srv.baseUrl}/api/incidents/${inc2}/manage`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${responderToken}` },
        body: JSON.stringify({ status: 'In progress', assignedTeam: 'North Rescue 4' }),
      });
      assert.equal(conflictAssign.status, 409);

      // 6. Resolve inc1; Responder cannot reopen Resolved (409), Administrator can reopen to Under review (200)
      const resolve1 = await fetch(`${srv.baseUrl}/api/incidents/${inc1}/manage`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${responderToken}` },
        body: JSON.stringify({ status: 'Resolved', note: 'Corridor cleared and confirmed.' }),
      });
      assert.equal(resolve1.status, 200);

      const respReopen = await fetch(`${srv.baseUrl}/api/incidents/${inc1}/manage`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${responderToken}` },
        body: JSON.stringify({ status: 'Under review' }),
      });
      assert.equal(respReopen.status, 409);

      const adminReopen = await fetch(`${srv.baseUrl}/api/incidents/${inc1}/manage`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ status: 'Under review', note: 'Admin quality audit reopen.' }),
      });
      assert.equal(adminReopen.status, 200);
    } finally {
      await srv.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test('Persistence directory resolver rejects API-key-like strings and never creates secret-named folders', () => {
    const fakeSecretDir = 'AQ.TestSecretShouldNeverBeDirectoryName12345';
    const repo = new FrostlineRepository(fakeSecretDir);
    assert.ok(!repo.dataDir.includes('AQ.TestSecret'));
    assert.equal(fs.existsSync(path.resolve(process.cwd(), fakeSecretDir)), false);
  });
});

