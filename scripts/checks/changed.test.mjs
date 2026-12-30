// Run with `node --test scripts/checks/changed.test.mjs`. CI runs it in the `static` job.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { lintParts } from '../lint.mjs';
import { localChecks, stepsOf } from './changed.mjs';

const workflow = readFileSync(new URL('../../.github/workflows/checks.yml', import.meta.url), 'utf8');
const local = (outputs, { files = ['eslint.config.js'], database = false } = {}) => {
  const { run, left } = localChecks(outputs, workflow, { files, database });
  return { names: run.map((check) => check.name), text: JSON.stringify(run), left: left.map(([what]) => what) };
};

test('reads one-line and longer commands of a job, and stops at its end', () => {
  const text =
    '\njobs:\n  one:\n    steps:\n      - uses: x\n      - name: a\n        if: b\n        run: c\n      - name: d\n        run: |\n          e\n\n          f\n\n  # two\n  two:\n    steps:\n      - name: g\n        run: h\n';
  assert.deepEqual(stepsOf(text, 'one'), [
    { name: 'a', condition: 'b', run: 'c' },
    { name: 'd', condition: undefined, run: 'e\n\nf' },
  ]);
  assert.throws(() => stepsOf(text, 'three'));
});

test('text alone runs the checks of text and leaves nothing', () => {
  const { names, left } = local({ static: 'format', backend: 'skip', client: 'skip' });
  assert.equal(names.length, 3);
  assert.deepEqual(left, []);
});

test('everything runs all that needs no database and no browser, and names the rest', () => {
  const { text, left } = local({});
  for (const part of [
    '@knowscroll/scroll-model test',
    '@knowscroll/worker test',
    '@knowscroll/client-core test',
    '@knowscroll/ui test --maxWorkers=2',
    '@knowscroll/client build',
    'component tests',
    'lint: apps/client',
    '"knip"',
  ])
    assert.ok(text.includes(part), part);
  assert.doesNotMatch(text, /"writes"/);
  assert.deepEqual(left, [
    'the probes of the lint and import rules',
    'integration tests',
    'the gallery export',
    'browser tests',
    'the deployed release, started',
    'simulation',
  ]);
  const withDatabase = local({}, { database: true });
  assert.ok(withDatabase.names.includes('integration tests'));
  assert.ok(!withDatabase.left.includes('integration tests'));
});

test('one side alone runs only its own tests and builds', () => {
  const backend = local({ client: 'skip', e2e: 'skip' });
  assert.ok(!backend.names.includes('component tests'));
  assert.doesNotMatch(backend.text, /client build/);
  assert.ok(!backend.left.includes('browser tests'));

  const client = local({
    simulation: 'skip',
    build: 'skip',
    release: 'skip',
    backend: 'scans',
    scans: 'src/a.test.ts',
    client_matrix: '[]',
    component_files: 'features/a.tsx features/b.tsx',
  });
  assert.match(client.text, /"--findRelatedTests","features\/a\.tsx","features\/b\.tsx"/);
  assert.match(client.text, /"vitest","run","src\/a\.test\.ts"/);
  assert.doesNotMatch(client.text, /client-core test|worker test/);
  assert.deepEqual(client.left, ['the probes of the lint and import rules', 'the gallery export', 'browser tests']);
});

test('lint runs where files changed, and everywhere when its settings did', () => {
  const lint = (...files) => local({}, { files }).names.filter((name) => name.startsWith('lint: '));
  assert.deepEqual(lint('packages/ui/src/a.tsx', 'packages/ui-kit/a.ts'), [
    'lint: packages/ui, packages/client-core',
    'lint: the rest of the tree',
  ]);
  assert.deepEqual(lint('apps/worker/src/a.ts'), ['lint: apps/api, apps/worker']);
  assert.equal(lint('apps/worker/src/a.ts', 'pnpm-lock.yaml').length, lintParts().length);
  const { left } = local({}, { files: ['apps/worker/src/a.ts'] });
  assert.ok(left.includes('lint of the folders you did not change'));
});
