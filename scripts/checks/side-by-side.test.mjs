// Run with `node --test scripts/checks/side-by-side.test.mjs`. CI runs it in the `static` job.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { next, runSideBySide } from './side-by-side.mjs';

const machine = { cores: 3, gigabytes: 10 };
const names = (checks) => checks.map((check) => check.name).join(' ');

test('starts checks in order, as many as the cores and the memory allow', () => {
  const [big, large, small, tiny, last] = [6, 5, 3, 1, 1].map((gigabytes, index) => ({ name: `${index}`, gigabytes }));
  assert.equal(names(next({ waiting: [big, large, small, tiny, last], running: [], ...machine })), '0 2 3');
  assert.equal(names(next({ waiting: [large, last], running: [big, small, tiny], ...machine })), '');
  assert.equal(names(next({ waiting: [large, last], running: [small, tiny], ...machine })), '1');
});

test('counts the cores a check takes', () => {
  const [wide, narrow, last] = [{ name: 'wide', cores: 2 }, { name: 'narrow' }, { name: 'last' }];
  assert.equal(names(next({ waiting: [wide, narrow, last], running: [], ...machine })), 'wide narrow');
  assert.equal(names(next({ waiting: [wide, narrow], running: [last, narrow], ...machine })), 'narrow');
});

test('a check larger than the machine runs on its own instead of never', () => {
  const huge = { name: 'huge', gigabytes: 40 };
  assert.equal(names(next({ waiting: [huge, { name: 'a' }], running: [], ...machine })), 'huge');
  assert.equal(names(next({ waiting: [huge], running: [{ name: 'a' }], ...machine })), '');
});

test('a check that writes into the tree runs alone and after all the others', () => {
  const probe = { name: 'probe', writes: true };
  const other = { name: 'other', writes: true };
  const reader = { name: 'reader' };
  assert.equal(names(next({ waiting: [probe, reader], running: [], ...machine })), 'reader');
  assert.equal(names(next({ waiting: [probe], running: [reader], ...machine })), '');
  assert.equal(names(next({ waiting: [probe, other], running: [], ...machine })), 'probe');
  assert.equal(names(next({ waiting: [other], running: [probe], ...machine })), '');
});

test('runs every check, and names each one that failed, was stopped or could not start', async () => {
  const node = (name, code) => ({ name, command: [process.execPath, '-e', code] });
  const checks = [
    node('fails', 'console.log("why it failed"); process.exit(3)'),
    node('passes', ''),
    node('is stopped', 'process.kill(process.pid, "SIGKILL")'),
    { name: 'is not installed', command: ['ks-no-such-program'] },
    { ...node('passes too', ''), writes: true },
  ];
  const lines = [];
  const failed = await runSideBySide(checks, { ...machine, cwd: process.cwd(), log: (line) => lines.push(line) });
  assert.deepEqual(failed.sort(), ['fails', 'is not installed', 'is stopped']);
  for (const { name } of checks) {
    assert.equal(lines.filter((line) => line.includes(`  ${name} (`)).length, 1, name);
    // If the run is stopped, its log still says which check hung.
    assert.ok(lines.includes(`starts  ${name}`), name);
  }
  assert.match(lines.join('\n'), /why it failed/);
});
