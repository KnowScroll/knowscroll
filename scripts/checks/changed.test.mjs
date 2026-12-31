// Run with `node --test scripts/checks/changed.test.mjs`. CI runs it in the `static` job.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { lintParts } from '../lint.mjs';
import { localChecks, stepsOf } from './changed.mjs';

const workflow = readFileSync(new URL('../../.github/workflows/checks.yml', import.meta.url), 'utf8');
const local = (outputs, { files = ['eslint.config.js'], present = files, database = false } = {}) => {
  const { run, left } = localChecks(outputs, workflow, { files, present, database });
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

const CHECKSUMS = [
  'v2.1 design export matches its recorded SHA-256 list',
  'v3 design files match their recorded SHA-256 list',
  'Vendored Cutroom wire schema matches its pinned upstream hashes',
];

test('text alone runs the checks of text and of the repository itself', () => {
  const { names, text, left } = local({ static: 'format', backend: 'skip', client: 'skip' }, { files: ['docs/a.md'] });
  assert.ok(names.includes('format'));
  for (const part of ['scripts/issue-context/', '.githooks/hooks.test.mjs', 'node scripts/fixed-waits.mjs'])
    assert.ok(text.includes(part), part);
  assert.doesNotMatch(text, /sha256sum|eslint|tsc/);
  assert.deepEqual(left, CHECKSUMS);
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
    ...CHECKSUMS,
    'the probes of the lint and import rules',
    'integration tests',
    'the gallery export',
    'browser tests',
    'the generated database types and the deployed release',
    'a build that is missing from a step',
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
  assert.deepEqual(client.left, [...CHECKSUMS, 'the probes of the lint and import rules', 'the gallery export', 'browser tests']);
});

test('a changed manifest or lockfile is held against the other', () => {
  const names = (...files) => local({}, { files }).names;
  for (const file of ['package.json', 'apps/api/package.json', 'pnpm-lock.yaml'])
    assert.equal(names(file)[0], 'the lockfile holds what the manifests ask for');
  assert.ok(!names('apps/api/src/main.ts').includes('the lockfile holds what the manifests ask for'));
});

test('format reads the files that changed and are still there, and all of them when a setting changed', () => {
  const format = (files, present = files) => local({ static: 'format' }, { files, present }).text;
  assert.match(format(['docs/a.md', 'docs/gone.md'], ['docs/a.md']), /"prettier","--check","--ignore-unknown","docs\/a\.md"\]/);
  for (const setting of ['.prettierrc.json', 'apps/client/package.json', '.prettierignore'])
    assert.match(format(['docs/a.md', setting]), /"pnpm","format:check"/, setting);
  assert.match(format(['docs/gone.md'], []), /"pnpm","format:check"/);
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
