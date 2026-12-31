import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, copyFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const runner = fileURLToPath(new URL('../scripts/run-mobile-tests.mjs', import.meta.url));
const tests = fileURLToPath(new URL('.', import.meta.url));
function fixture(t, realTests = false) {
  const dir = mkdtempSync(join(tmpdir(), 'flexa-preflight-required-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, 'scripts'));
  mkdirSync(join(dir, 'lib'));
  if (realTests) symlinkSync(tests, join(dir, 'tests'), 'junction');
  else mkdirSync(join(dir, 'tests'));
  const script = join(dir, 'scripts', 'run-mobile-tests.mjs');
  copyFileSync(runner, script);
  return spawnSync(process.execPath, [script], { encoding: 'utf8', timeout: 15000 });
}

test('preflight fails closed when mandatory test files are missing', (t) => {
  const result = fixture(t);
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /Required mobile preflight test files missing/);
  assert.match(result.stderr, /tests\/controlDesign.test.js/);
  assert.doesNotMatch(result.stdout, /Mobile preflight tests passed/);
});

test('preflight fails closed when mandatory lib smoke files are missing', (t) => {
  const result = fixture(t, true);
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /lib\/nativePath.test.ts/);
  assert.doesNotMatch(result.stdout, /Mobile preflight tests passed/);
});
