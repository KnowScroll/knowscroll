/**
 * `pnpm check:changed`: runs here what CI will run for a pull request with the changes of this checkout,
 * committed or not, and says what it leaves to CI. `decide.mjs` chooses, as it does in CI, and the commands
 * are read from checks.yml, so the two cannot drift apart.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { availableParallelism, loadavg, totalmem } from 'node:os';
import { fileURLToPath } from 'node:url';

import { decide } from './decide.mjs';
import { runSideBySide } from './side-by-side.mjs';
import { staticChecks } from './static.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
/** Big processes at once, all checks together: people and agents share a machine, and a test must not run out of time. */
const PROCESSES = 3;
/** Test workers of one check, which counts as that many processes. */
const WORKERS = 2;

/** The steps of a job of checks.yml that run a command. */
export function stepsOf(workflow, job) {
  const start = workflow.indexOf(`\n  ${job}:\n`);
  if (start < 0) throw new Error(`checks.yml has no job ${job}`);
  const [text] = workflow.slice(start + 1).split(/\n(?= {2}\S)/);
  return text
    .split(/\n {6}- /)
    .slice(1)
    .flatMap((step) => {
      const run = /^ {8}run: (?:\|\n((?:(?: {10}.*)?\n?)+)|(.*))/m.exec(step);
      if (!run) return [];
      return {
        name: /^name: (.*)/.exec(step)?.[1],
        condition: /^ {8}if: (.*)/m.exec(step)?.[1],
        run: (run[1] ?? run[2]).replace(/^ {10}/gm, '').trim(),
      };
    });
}

function step(workflow, job, name) {
  const found = stepsOf(workflow, job).find((candidate) => candidate.name?.startsWith(name));
  if (!found) throw new Error(`the job ${job} of checks.yml has no step "${name}"`);
  return found.run;
}

const tests = (name, command, gigabytes) => ({ name, command, cores: WORKERS, gigabytes });
const bash = (script) => ['bash', '-eo', 'pipefail', '-c', script];

const unitSteps = (workflow, job) =>
  stepsOf(workflow, job)
    .filter(({ condition }) => condition === "matrix.part == 'unit'")
    .map(({ name, run }) => tests(name, bash(name.includes('jest') ? `${run} --maxWorkers=${WORKERS}` : run), 2));

/** The tests of the repository's own scripts and lists, which CI runs for every change. */
function integrityChecks(workflow) {
  const steps = stepsOf(workflow, 'integrity');
  const here = steps.filter(({ run }) => run.split('\n').every((line) => /^node (--test |scripts\/)/.test(line)));
  return {
    integrity: here.map(({ name, run }) => ({ name, command: bash(run) })),
    left: steps.filter((other) => !here.includes(other)).map(({ name }) => [name, 'needs the tools of CI']),
  };
}

/** What CI's first step of nearly every job refuses: a lockfile that does not hold what the manifests ask for. */
const DEPENDENCIES = /(^|\/)(package\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml)$/;
const LOCKFILE = {
  name: 'the lockfile holds what the manifests ask for',
  command: ['pnpm', 'install', '--frozen-lockfile', '--lockfile-only'],
};

/** Settings that decide what lint finds in files that did not change. */
const LINT_SETTINGS = /^(eslint\.config\.js|tsconfig\.base\.json|pnpm-lock\.yaml|scripts\/lint\.mjs)$/;

/** Settings that decide how files are formatted that did not change. */
const FORMAT_SETTINGS = /(^|\/)(\.prettierrc.*|prettier\.config\..*|\.prettierignore|\.editorconfig|package\.json|pnpm-lock\.yaml)$/;

/** Prettier reads one file at a time, so the changed files are enough, unless a setting changed. */
function formatOf(check, files, present) {
  if (check.name !== 'format' || files.some((file) => FORMAT_SETTINGS.test(file)) || present.length === 0) return check;
  return { ...check, command: ['pnpm', 'exec', 'prettier', '--check', '--ignore-unknown', ...present] };
}

/** The lint parts that hold a changed file; all of them when a setting changed. */
function lintOf(files) {
  const parts = staticChecks('lint');
  if (files.some((file) => LINT_SETTINGS.test(file))) return parts;
  const holds = (part, file) => part.folders.some((folder) => file.startsWith(`${folder}/`));
  return parts.filter((part) =>
    part.folders.length > 0
      ? files.some((file) => holds(part, file))
      : files.some((file) => !parts.some((other) => holds(other, file))),
  );
}

/** What to run here, and what is left to CI with the reason, for the outputs of `decide`. */
export function localChecks(outputs, workflow, { files, present, database }) {
  const reading = (part) => staticChecks(part).map((check) => formatOf(check, files, present));
  const { integrity, left } = integrityChecks(workflow);
  if (outputs.static === 'format') return { run: [...reading('text'), ...integrity], left };
  const run = [...reading('others').filter((check) => !check.writes), ...integrity];
  if (files.some((file) => DEPENDENCIES.test(file))) run.unshift(LOCKFILE);
  left.push(['the probes of the lint and import rules', 'they put files into the working tree']);

  if (outputs.backend === 'scans') {
    const command = ['pnpm', '--filter', '@knowscroll/backend', 'exec', 'vitest', 'run', ...outputs.scans.split(' ')];
    run.push(tests('backend tests that read the whole repository', command, 2));
  } else if (outputs.backend !== 'skip') {
    run.push(...unitSteps(workflow, 'backend-tests'));
    if (database) {
      const command = ['pnpm', '--filter', '@knowscroll/integration-tests', 'test'];
      run.push(tests('integration tests', command, 3));
    } else left.push(['integration tests', 'KS_TEST_DATABASE_URL names no disposable PostgreSQL']);
  }

  const builds = [];
  if (outputs.client !== 'skip') {
    builds.push(step(workflow, 'client-build', 'Build the packages the web export bundles'));
    builds.push(step(workflow, 'client-build', 'Web export'));
    builds.push(step(workflow, 'client-build', 'The production export carries no developer gallery'));
    left.push(['the gallery export', 'the web export here bundles nearly the same code']);
    // With a matrix of its own, CI runs only the component tests related to the change.
    if (!outputs.client_matrix) run.push(...unitSteps(workflow, 'client-tests'));
    const related = outputs.component_files ? ['--findRelatedTests', ...outputs.component_files.split(' ')] : [];
    const command = ['pnpm', '--filter', '@knowscroll/client', 'test', `--maxWorkers=${WORKERS}`, ...related];
    run.push(tests('component tests', command, 3));
    if (outputs.e2e !== 'skip') left.push(['browser tests', 'too long for one machine']);
  }
  if (outputs.build !== 'skip') {
    builds.push(step(workflow, 'build', 'Build packages, API and worker'));
    left.push(['the generated database types and the deployed release', 'need a database and minutes']);
    left.push(['a build that is missing from a step', 'an old dist folder here can hide it']);
  }
  // One after another: they write the same dist folders. The export goes first, because it must do with the few
  // packages its own step builds.
  if (builds.length > 0) run.push({ name: 'builds', command: bash(builds.join('\n')), cores: 2, gigabytes: 3 });
  if (outputs.simulation !== 'skip') left.push(['simulation', 'needs a database and minutes']);
  const lint = lintOf(files);
  if (lint.length < staticChecks('lint').length) {
    left.push(['lint of the folders you did not change', 'slow, and it seldom finds anything']);
  }
  return { run: [...run, ...lint], left };
}

function changes() {
  const list = (...args) =>
    execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
      .split('\0')
      .filter(Boolean);
  const base = execFileSync('git', ['merge-base', 'HEAD', 'origin/dev'], { cwd: root, encoding: 'utf8' }).trim();
  const added = list('ls-files', '-z', '--others', '--exclude-standard');
  const newer = execFileSync('git', ['rev-list', '--count', 'HEAD..origin/dev'], { cwd: root, encoding: 'utf8' });
  return {
    base,
    added,
    newer: Number(newer),
    files: [...list('diff', '--no-renames', '--name-only', '-z', base), ...added],
    tracked: [...list('ls-files', '-z'), ...added].filter((path) => existsSync(root + path)),
  };
}

async function main() {
  const { base, added, newer, files, tracked } = changes();
  if (files.length === 0) return console.log(`nothing changed since ${base.slice(0, 9)}`);
  const { level, why, outputs } = decide({ files, tracked, read: (path) => readFileSync(root + path, 'utf8') });
  const workflow = readFileSync(`${root}.github/workflows/checks.yml`, 'utf8');
  const { run, left } = localChecks(outputs, workflow, {
    files,
    present: files.filter((file) => existsSync(root + file)),
    database: Boolean(process.env.KS_TEST_DATABASE_URL),
  });
  console.log(`${files.length} files changed since ${base.slice(0, 9)} of dev. CI runs: ${level}`);
  for (const line of why) console.log(`  ${line}`);
  if (added.length > 0) console.log(`\nNot in git yet, so CI will not have them: ${added.join(', ')}`);
  if (newer > 0) console.log(`\ndev has ${newer} commits that are not here. CI tests them together: merge dev first.`);
  console.log('\nLeft to CI:');
  for (const [what, reason] of left) console.log(`  ${what}: ${reason}`);
  console.log(`\nRunning ${run.length} checks here.`);
  const cores = availableParallelism();
  if (loadavg()[0] > cores) {
    console.log(`This machine is busy (load ${loadavg()[0].toFixed(0)} on ${cores} cores): a test may run out of time.`);
  }
  process.env.VITEST_MAX_WORKERS = String(WORKERS);
  const failed = await runSideBySide(run, { cores: PROCESSES, gigabytes: totalmem() / 2 ** 30 / 2, cwd: root });
  if (failed.length > 0) process.exitCode = 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
