import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { BASELINE, countWaits, main } from './fixed-waits.mjs';

const scratch = mkdtempSync(join(tmpdir(), 'ks waits '));
after(() => rmSync(scratch, { recursive: true, force: true }));

function checkout(files) {
  const root = mkdtempSync(join(scratch, 'checkout-'));
  execFileSync('git', ['init', '--quiet'], { cwd: root });
  for (const [path, text] of Object.entries(files)) put(root, path, text);
  return root;
}

function put(root, path, text) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
}

function check(root, ...args) {
  const printed = [];
  const status = main(root, args, (line) => printed.push(line));
  return { status, output: printed.join('\n') };
}

const waits = (count) => 'await page.waitForTimeout(100);\n'.repeat(count);
const spec = 'apps/client/e2e/a.spec.ts';

test('counts browser waits and hand-made sleeps, not a yield to the event loop', () => {
  assert.equal(countWaits(waits(2)), 2);
  assert.equal(countWaits('await new Promise((resolve) => setTimeout(resolve, 20));'), 1);
  assert.equal(countWaits('new Promise<void>((done) => {\n  setTimeout(done, ms);\n})'), 1);
  assert.equal(countWaits('new Promise(resolve => globalThis.setTimeout(resolve, 5_000))'), 1);
  assert.equal(countWaits('new Promise((resolve, reject) => setTimeout(resolve, 20))'), 1);
  assert.equal(countWaits('new Promise((r) => setTimeout(() => r(), 50))'), 1);
  assert.equal(countWaits('new Promise((done) => { setTimeout(() => { done(Date.now()); }, ms); })'), 1);
  assert.equal(countWaits('new Promise((resolve) => window.setTimeout(resolve, 50))'), 1);
  const imported = "import { setTimeout as sleep } from 'node:timers/promises';\n";
  assert.equal(countWaits(imported + 'await sleep(20);\nawait sleep(0);\ntest.sleep(5);'), 1);
  assert.equal(countWaits("import { setTimeout } from 'timers/promises';\nawait setTimeout(20);"), 1);
  assert.equal(countWaits("import timers from 'node:timers/promises';\nawait timers.setTimeout(20);"), 1);
  for (const text of [
    imported,
    'new Promise((resolve) => setTimeout(() => resolve(), 0))',
    'new Promise((resolve, reject) => setTimeout(() => reject(new Error()), 5000))',
    'new Promise((resolve) => setTimeout(resolve, 0))',
    'new Promise((resolve) => setTimeout(resolve))',
    "setTimeout(() => { throw new Error('later'); }, 50)",
    'test.setTimeout(120_000)',
  ]) {
    assert.equal(countWaits(text), 0, text);
  }
});

test('refuses more waits in a file, and a wait in a new file, and says what to do instead', () => {
  const root = checkout({ [spec]: waits(1) });
  assert.equal(check(root, '--write').status, 0);
  assert.equal(check(root).status, 0);
  put(root, spec, waits(2));
  const more = check(root);
  assert.equal(more.status, 1);
  assert.match(more.output, /a\.spec\.ts: 2 \(baseline 1\)/);
  assert.match(more.output, /toBeVisible/);
  put(root, spec, waits(1));
  put(root, 'packages/x/src/b.test.ts', 'await new Promise((resolve) => setTimeout(resolve, 9));\n');
  assert.match(check(root).output, /b\.test\.ts: 1 \(baseline 0\)/);
});

test('fewer waits fail until the baseline is lowered; --write lowers it and never raises it', () => {
  const root = checkout({ [spec]: waits(3) });
  check(root, '--write');
  put(root, spec, waits(1));
  const fewer = check(root);
  assert.equal(fewer.status, 1);
  assert.match(fewer.output, /a\.spec\.ts: 1 \(baseline 3\)/);
  assert.match(fewer.output, /lower the baseline with --write/);
  assert.equal(check(root, '--write').status, 0);
  assert.equal(check(root).status, 0);
  assert.deepEqual(JSON.parse(readFileSync(join(root, BASELINE), 'utf8')), { [spec]: 1 });
  put(root, spec, waits(2));
  assert.equal(check(root, '--write').status, 1);
  assert.deepEqual(JSON.parse(readFileSync(join(root, BASELINE), 'utf8')), { [spec]: 1 });
});

test('only test files are counted', () => {
  const root = checkout({ 'apps/client/features/a.ts': waits(1), 'docs/a.md': waits(1) });
  assert.equal(check(root, '--write').status, 0);
  assert.deepEqual(JSON.parse(readFileSync(join(root, BASELINE), 'utf8')), {});
});

test('this checkout matches its baseline', () => {
  const result = check(fileURLToPath(new URL('..', import.meta.url)));
  assert.equal(result.status, 0, result.output);
});
