/**
 * The `plan` job of checks.yml, on pull requests: reads the files the pull request changes, asks
 * `decide.mjs` which checks they need, and writes the answer as step outputs and a job summary. The
 * summary also says how far code and tests grow and which packages are new (`growth.mjs`).
 *
 * Only what narrows the run is written, so whatever goes wrong here (an error, a missing base, this
 * script not starting at all) leaves every output empty and every job running.
 *
 * Narrowing needs a merge queue to run everything afterwards, so it happens only for pull requests
 * into the branch named by KS_QUEUED_BRANCH.
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';

import { decide } from './decide.mjs';
import { growth, readNumstat } from './growth.mjs';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const list = (...args) =>
  git(...args)
    .split('\0')
    .filter(Boolean);

/** The changes of the pull request's merge commit over its base. A rename counts under both names. */
function changedFiles() {
  git('rev-parse', '--verify', '--quiet', 'HEAD^2');
  return list('diff', '--no-renames', '--name-only', '-z', 'HEAD^1', 'HEAD');
}

function choose({ GITHUB_EVENT_NAME, GITHUB_BASE_REF, KS_QUEUED_BRANCH }) {
  const everything = (why) => ({ level: 'everything', why: [why], outputs: {} });
  if (GITHUB_EVENT_NAME !== 'pull_request') return everything(`a ${GITHUB_EVENT_NAME} run checks everything`);
  if (GITHUB_BASE_REF !== KS_QUEUED_BRANCH) return everything(`no merge queue follows on ${GITHUB_BASE_REF}`);
  return decide({
    files: changedFiles(),
    tracked: list('ls-files', '-z'),
    read: (path) => readFileSync(path, 'utf8'),
  });
}

function report({ level, why, outputs }) {
  const jobs = {
    'backend tests': { skip: 'skipped', scans: 'only the tests that read the whole repository' }[outputs.backend],
    simulation: outputs.simulation && 'skipped',
    'build and release': outputs.build && 'skipped',
    'client build and component tests':
      outputs.client === 'skip' ? 'skipped' : outputs.component_files && 'only the tests related to the changes',
    'browser tests': outputs.e2e ? 'skipped' : outputs.e2e_specs?.replaceAll('.spec.ts', ''),
    static: outputs.static && 'the format check only',
  };
  return [
    `### This pull request runs: ${level}`,
    ...why.map((line) => `- ${line}`),
    ...Object.entries(jobs).map(([job, what]) => `- ${job}: ${what || (level === 'text' ? 'skipped' : 'all')}`),
    level === 'everything'
      ? ''
      : 'The merge queue runs every job and every test on the exact commit before it lands, so a failure this run did not choose shows there.',
  ].join('\n');
}

/** What the pull request adds, for its reviewer. */
function reportGrowth() {
  const changes = readNumstat(git('diff', '--no-renames', '--numstat', '-z', 'HEAD^1', 'HEAD'));
  const manifestAt = (commit, path) => {
    const [known] = list('ls-tree', '--name-only', '-z', commit, '--', path);
    return known && JSON.parse(git('show', `${commit}:${path}`));
  };
  const manifests = changes
    .filter(({ path }) => /(^|\/)package\.json$/.test(path))
    .map(({ path }) => ({ before: manifestAt('HEAD^1', path), after: manifestAt('HEAD', path) }));
  return ['### What it adds', ...growth(changes, manifests)].join('\n');
}

let chosen;
try {
  chosen = choose(process.env);
} catch (error) {
  console.log(`::warning::the plan failed, so everything runs: ${String(error.message).split('\n')[0]}`);
  chosen = { level: 'everything', why: ['the plan failed'], outputs: {} };
}
let added = '';
try {
  if (process.env.GITHUB_EVENT_NAME === 'pull_request') added = reportGrowth();
} catch (error) {
  console.log(`::warning::what the pull request adds could not be counted: ${String(error.message).split('\n')[0]}`);
}
const summary = [report(chosen), added].filter(Boolean).join('\n\n');
console.log(summary);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summary}\n`);
const lines = Object.entries(chosen.outputs).map(([name, value]) => `${name}=${value}\n`);
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, lines.join(''));
