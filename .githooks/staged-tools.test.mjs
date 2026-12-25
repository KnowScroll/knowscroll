// Format and lint in pre-commit, with the workspace's own settings. Needs the installed dependencies.
import assert from 'node:assert/strict';
import { cpSync, readFileSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { git, repository, ROOT, run, write } from './test-repo.mjs';

function workspace() {
  const { work } = repository();
  for (const name of ['package.json', 'eslint.config.js', '.prettierrc.json', '.prettierignore']) {
    cpSync(join(ROOT, name), join(work, name));
  }
  symlinkSync(join(ROOT, 'node_modules'), join(work, 'node_modules'), 'dir');
  return work;
}

/** Stages one file and tries to commit it. */
function commit(work, path, text) {
  write(work, path, text);
  git(work, 'add', '--', path);
  return run(work, 'git', ['commit', '-m', 'try']);
}

test('refuses a file that is not formatted, and leaves it as it was', () => {
  const work = workspace();
  const text = 'export const answer   =   "42"\n';
  const result = commit(work, 'packages/x/src/a.ts', text);
  assert.notEqual(result.status, 0, result.output);
  assert.match(result.output, /not formatted:\s+packages\/x\/src\/a\.ts/);
  assert.equal(readFileSync(join(work, 'packages/x/src/a.ts'), 'utf8'), text);
});

test('refuses a lint error', () => {
  const work = workspace();
  const result = commit(work, 'packages/x/src/a.ts', 'export const same = (a: number) => a == 1;\n');
  assert.notEqual(result.status, 0, result.output);
  assert.match(result.output, /lint errors:\s+packages\/x\/src\/a\.ts:1: .*\(eqeqeq\)/);
});

test('allows clean code, a disable comment for a typed rule, and files nothing formats or lints', () => {
  const work = workspace();
  write(work, 'docs/notes.md', '*  loose   markdown\n');
  write(work, 'scripts/tool.mjs', 'if (1 == 1) {}\n');
  git(work, 'add', 'docs', 'scripts');
  const typed =
    '// eslint-disable-next-line @typescript-eslint/no-floating-promises -- the caller awaits it\n' +
    'export const start = () => Promise.resolve();\n';
  const result = commit(work, 'packages/x/src/a.ts', typed);
  assert.equal(result.status, 0, result.output);
  assert.doesNotMatch(result.output, /not checked|skipped|left to CI/);
});

test('refuses a file it cannot parse, by name, and still checks the others', () => {
  const work = workspace();
  write(work, 'packages/x/data.json', '<<<<<<< ours\n{ "a": 1 }\n=======\n{ "a": 2 }\n>>>>>>> theirs\n');
  git(work, 'add', 'packages/x/data.json');
  const result = commit(work, 'packages/x/src/a.ts', 'export const answer   =   "42"\n');
  assert.notEqual(result.status, 0, result.output);
  assert.match(result.output, /packages\/x\/data\.json: cannot be checked/);
  assert.match(result.output, /packages\/x\/src\/a\.ts/);
});

test('lets the commit pass with a warning when a plugin of the lint settings is not installed', () => {
  const work = workspace();
  write(work, 'eslint.config.js', "import 'eslint-plugin-that-is-not-installed';\nexport default [];\n");
  const result = commit(work, 'packages/x/src/a.ts', 'export const a = 1;\n');
  assert.equal(result.status, 0, result.output);
  assert.match(result.output, /dependencies are not installed/);
});

test('refuses when the check itself breaks for another reason', () => {
  const work = workspace();
  write(work, 'eslint.config.js', 'export default [ this is not JavaScript\n');
  const result = commit(work, 'packages/x/src/a.ts', 'export const a = 1;\n');
  assert.notEqual(result.status, 0, result.output);
  assert.match(result.output, /cannot be checked|the check itself failed/);
});

test('leaves format and lint of a very large commit to CI', () => {
  const work = workspace();
  for (let index = 0; index < 41; index += 1) write(work, 'packages/x/src/f' + index + '.ts', 'export const  a = 1\n');
  git(work, 'add', 'packages');
  const result = run(work, 'git', ['commit', '-m', 'many']);
  assert.equal(result.status, 0, result.output);
  assert.match(result.output, /left to CI/);
});
