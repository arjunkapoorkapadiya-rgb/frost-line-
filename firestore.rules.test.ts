import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const RULES_PATH = path.resolve(process.cwd(), 'firestore.rules');
const rulesText = fs.readFileSync(RULES_PATH, 'utf8');

test('firestore.rules enforces default deny, email verification, and valid document IDs', () => {
  assert.ok(rulesText.includes("rules_version = '2';"));
  assert.ok(rulesText.includes('allow read, write: if false;'));
  assert.ok(rulesText.includes('request.auth.token.email_verified == true'));
  assert.ok(rulesText.includes('function isValidId(id)'));
  assert.ok(!rulesText.includes('allow read, write: if true'));
});

test('firestore.rules prevents user directory listing and self-escalation of roles', () => {
  assert.ok(rulesText.includes('allow list: if isAdmin();'));
  assert.ok(
    rulesText.includes("request.resource.data.role in ['citizen', 'volunteer'] || isAdmin()")
  );
  assert.ok(rulesText.includes('request.resource.data.role == resource.data.role'));
});

test('firestore.rules closes assistanceRequests arbitrary update vulnerability via affectedKeys().hasOnly()', () => {
  assert.ok(
    rulesText.includes(
      "request.resource.data.diff(resource.data).affectedKeys().hasOnly(['notes', 'urgency', 'locationName', 'status'])"
    )
  );
  assert.ok(
    rulesText.includes(
      "request.resource.data.diff(resource.data).affectedKeys().hasOnly(['assignedVolunteerUid', 'assignedVolunteerName', 'status'])"
    )
  );
  assert.ok(rulesText.includes("resource.data.status != 'completed'"));
});

test('firestore.rules passes @firebase/eslint-plugin-security-rules with 0 errors and 0 warnings', async () => {
  const { ESLint } = await import('eslint');
  const pluginMod = await import('@firebase/eslint-plugin-security-rules');
  const plugin = pluginMod.default;
  const flatConfig = plugin.configs['flat/recommended'];
  const eslint = new ESLint({
    overrideConfigFile: true,
    overrideConfig: (Array.isArray(flatConfig) ? flatConfig : [flatConfig]) as any,
  });
  const results = await eslint.lintFiles([RULES_PATH]);
  const totalErrors = results.reduce((acc, r) => acc + r.errorCount, 0);
  const totalWarnings = results.reduce((acc, r) => acc + r.warningCount, 0);
  assert.equal(totalErrors, 0, `Expected 0 security rule errors, got ${totalErrors}`);
  assert.equal(totalWarnings, 0, `Expected 0 security rule warnings, got ${totalWarnings}`);
});
