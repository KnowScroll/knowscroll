// Run with `node --test scripts/checks/static.test.mjs`. CI runs it in the `static` job.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { lintParts } from '../lint.mjs';
import { staticChecks } from './static.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean);
const commands = (part) => staticChecks(part).map((check) => check.command.join(' '));

test('every file is in exactly one lint part', () => {
  const folders = lintParts().flatMap(({ name }) => (name === 'the rest of the tree' ? [] : name.split(', ')));
  for (const folder of folders) {
    assert.ok(
      tracked.some((path) => path.startsWith(`${folder}/`)),
      `${folder} is gone`,
    );
    const holders = folders.filter((other) => `${folder}/`.startsWith(`${other}/`));
    assert.deepEqual(holders, [folder], `${folder} is linted twice`);
  }
  const { command } = lintParts().at(-1);
  const ignored = command.filter((_, index) => command[index - 1] === '--ignore-pattern');
  assert.deepEqual(
    ignored,
    folders.map((folder) => `${folder}/`),
  );
  assert.equal(command.at(-1), '.');
});

test('the two machines run every check once, and a change of text runs a part of them', () => {
  const all = [...commands('lint'), ...commands('others')];
  assert.equal(new Set(all).size, all.length);
  for (const command of commands('text')) assert.ok(all.includes(command), command);
  assert.throws(() => staticChecks('format'));
  assert.throws(() => staticChecks(undefined));
});

test('every check script of the root manifest and every package with types is run', () => {
  const all = commands('others');
  const { scripts } = JSON.parse(readFileSync(`${root}package.json`, 'utf8'));
  const checks = Object.keys(scripts).filter((name) => /^(format:check|knip|boundaries.*|lint:.*)$/.test(name));
  assert.ok(checks.length >= 7);
  for (const name of checks) assert.ok(all.includes(`pnpm ${name}`), name);
  for (const path of tracked.filter((file) => file.endsWith('/tsconfig.json'))) {
    const folder = path.slice(0, -'/tsconfig.json'.length);
    assert.ok(all.includes(`pnpm --dir ${folder} typecheck`), folder);
  }
});

test('every check that writes into the tree says so', () => {
  const writing = staticChecks('others').filter((check) => check.name.startsWith('probe: '));
  assert.equal(writing.length, 3);
  for (const check of writing) assert.ok(check.writes, check.name);
});
