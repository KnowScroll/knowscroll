// Run with `node --test apps/client/e2e/split.test.mjs`. CI runs it in the `integrity` job.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { assertSameTests, lineOf, machinesFor, only, plan, secondsOf, testsOf, timesFrom } from './split-plan.mjs';

const times = {
  default: 7,
  files: { '[production] › a.spec.ts': 2 },
  tests: { '[production] › a.spec.ts › slow': 60, '[production] › b.spec.ts › group › long': 30 },
};
const at = (...path) => ({ path });
const many = Array.from({ length: 40 }, (_, i) => at('production', 'a.spec.ts', `quick ${i}`));
const tests = [
  at('production', 'a.spec.ts', 'slow'),
  at('production', 'b.spec.ts', 'group', 'long'),
  at('gallery', 'c.spec.ts', 'unknown'),
  ...many,
];
const linesOf = (parts) => parts.map((part) => part.lines);

test('a test weighs its recorded seconds, else the average of its file, else the default', () => {
  assert.equal(secondsOf(at('production', 'a.spec.ts', 'slow'), times), 60);
  assert.equal(secondsOf(at('production', 'a.spec.ts', 'new'), times), 2);
  assert.equal(secondsOf(at('gallery', 'a.spec.ts', 'new'), times), 7);
});

test('the parts are balanced by time, not by count, and hold every test once', () => {
  const parts = plan(tests, times, 3);
  assert.deepEqual(parts.flatMap((part) => part.lines).sort(), tests.map(({ path }) => lineOf(path)).sort());
  assert.equal(parts[0].tests.length, 1);
  const seconds = parts.map((part) => part.seconds);
  assert.equal(
    seconds.reduce((sum, value) => sum + value, 0),
    177,
  );
  assert.ok(Math.max(...seconds) - Math.min(...seconds) <= 2, `${seconds}`);
});

test('the same tests in any order give the same parts', () => {
  assert.deepEqual(linesOf(plan([...tests].reverse(), times, 3)), linesOf(plan(tests, times, 3)));
});

test('special characters stay in the line; a title a list cannot hold selects the block above it', () => {
  const awkward = [
    at('production', 'd.spec.ts', '/scroll/<id> (••• > "x") #1 [y]'),
    at('production', 'd.spec.ts', 'menu', 'File › Open'),
    at('production', 'd.spec.ts', 'menu', 'plain'),
    at('production', 'd.spec.ts', 'padded '),
  ];
  assert.deepEqual(plan(awkward.slice(0, 3), times, 1)[0].lines.sort(), [
    '[production] › d.spec.ts › /scroll/<id> (••• > "x") #1 [y]',
    '[production] › d.spec.ts › menu',
  ]);
  // The padded title can only be named by its file, which then holds the whole file together.
  const parts = plan(awkward, times, 2);
  assert.deepEqual(linesOf(parts), [['[production] › d.spec.ts'], []]);
  assert.equal(parts[0].tests.length, 4);
});

test('a test named like a describe block takes that block with it instead of running twice', () => {
  const nested = [at('production', 'e.spec.ts', 'sheet'), at('production', 'e.spec.ts', 'sheet', 'closes')];
  const parts = plan(nested, times, 2);
  assert.deepEqual(linesOf(parts), [['[production] › e.spec.ts › sheet'], []]);
  assert.equal(parts[0].tests.length, 2);
});

test('the same title in two files or two projects is two tests', () => {
  const twins = [
    at('production', 'a.spec.ts', 'same'),
    at('production', 'b.spec.ts', 'same'),
    at('gallery', 'a.spec.ts', 'same'),
  ];
  assert.equal(plan(twins, times, 2).flatMap((part) => part.tests).length, 3);
});

test('chosen specs keep exactly their tests, and a chosen spec without tests is refused', () => {
  assert.deepEqual(only(tests, []), tests);
  assert.deepEqual(only(tests, ['b.spec.ts', 'c.spec.ts']), tests.slice(1, 3));
  assert.throws(() => only(tests, ['b.spec.ts', 'gone.spec.ts']), /no test is listed for gone.spec.ts/);
});

test('as many machines as the time asks for, never more than allowed or than there is to share', () => {
  assert.equal(machinesFor(tests, times, 1, 60, 8), 3);
  assert.equal(machinesFor(tests, times, 1, 10, 8), 8);
  assert.equal(machinesFor(tests, times, 1, 1000, 8), 1);
  assert.equal(machinesFor(tests.slice(0, 1), times, 1, 10, 8), 1);
  // Two workers do them in half the time, so half as many machines are done as soon.
  assert.equal(machinesFor(tests, times, 2, 60, 8), 2);
});

test('a lost, doubled or foreign test is refused', () => {
  const two = [at('p', 'f', 'one'), at('p', 'f', 'two')];
  assertSameTests(two, [...two].reverse(), 'ok');
  assert.throws(() => assertSameTests(two, [two[0]], 'run'), /missing: \[p\] › f › two/);
  assert.throws(() => assertSameTests(two, [...two, two[0]], 'run'), /extra: \[p\] › f › one/);
  assert.throws(() => assertSameTests(two, [two[0], two[0]], 'run'), /2 differ/);
});

test('reads every test of a JSON report, with its describe titles and whether it has a result', () => {
  const report = {
    suites: [
      {
        title: 'a.spec.ts',
        file: 'a.spec.ts',
        specs: [{ title: 'top', tests: [{ projectName: 'production', results: [] }] }],
        suites: [
          {
            title: 'block',
            specs: [{ title: 'inner', tests: [{ projectName: 'production', results: [{ status: 'passed' }] }] }],
            suites: [{ title: '', specs: [{ title: 'unnamed block', tests: [{ projectName: 'production' }] }] }],
          },
        ],
      },
    ],
  };
  assert.deepEqual(testsOf(report), [
    { path: ['production', 'a.spec.ts', 'top'], ran: false },
    { path: ['production', 'a.spec.ts', 'block', 'inner'], ran: true },
    { path: ['production', 'a.spec.ts', 'block', 'unnamed block'], ran: false },
  ]);
});

test('records each test over ten seconds and the average of the others from a job log', () => {
  const log = [
    '2026-01-01T00:00:00.0000000Z   \u001b[32m✓\u001b[39m    1 [production] › e2e/a.spec.ts:3:1 › group › long (1.2m)',
    // As `gh run view --job <id> --log` prints it.
    'client e2e (1/8)\tUNKNOWN STEP\t2026-01-01T00:00:00.0000000Z   ^[[32m✓^[[39m    2 [production] › e2e/a.spec.ts:9:1 › quick ^[[2m(800ms)^[[22m',
    '2026-01-01T00:00:00.0000000Z   ✓    3 [production] › e2e/a.spec.ts:12:1 › middling (draws (twice)) (3.2s)',
    '2026-01-01T00:00:00.0000000Z   -    4 [production] › e2e/a.spec.ts:20:1 › skipped',
  ].join('\n');
  assert.deepEqual(timesFrom([log]), {
    default: 25.3,
    files: { '[production] › a.spec.ts': 2 },
    tests: { '[production] › a.spec.ts › group › long': 72 },
  });
});
