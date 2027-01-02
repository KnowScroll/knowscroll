/**
 * Splits the browser tests over CI machines by the time they take, one test at a time. Playwright's own
 * `--shard` cuts by count in file order, which leaves most of the slow tests on one machine.
 *
 *   node e2e/split.mjs run 3/8          run the third of eight parts (what checks.yml does)
 *   node e2e/split.mjs plan 8           show what each of eight parts would hold
 *   node e2e/split.mjs size 380 8       the parts that take at most 380 seconds each, at most 8, as JSON
 *   node e2e/split.mjs record <log...>  rewrite times.json from the browser job logs of a run
 *
 * KS_E2E_SPECS, a list of spec file names, limits all of these to those files (a pull request's choice,
 * scripts/checks/). Unset or empty means every test.
 *
 * No test may be lost quietly. Every machine lists all tests and computes the whole plan from the same
 * commit, then fails unless the parts together hold each chosen test exactly once, Playwright lists
 * exactly its part for the part's file, and every test of that part has a result after the run.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { assertSameTests, machinesFor, only, plan, testsOf, timesFrom } from './split-plan.mjs';

const here = (name) => fileURLToPath(new URL(name, import.meta.url));

/** Runs `playwright test` and returns its exit status and JSON report. */
function playwright(args, report, output = 'inherit') {
  const cli = createRequire(import.meta.url).resolve('@playwright/test/cli');
  const { status } = spawnSync(process.execPath, [cli, 'test', '-c', here('playwright.config.ts'), ...args], {
    stdio: ['inherit', output, 'inherit'],
    env: { ...process.env, PLAYWRIGHT_JSON_OUTPUT_FILE: report },
  });
  return { status, report: () => JSON.parse(readFileSync(report, 'utf8')) };
}

function listed(args, report) {
  // Its standard output would name every test again; load errors are in the report.
  const run = playwright([...args, '--list', '--reporter=json'], report, 'ignore');
  const listing = run.report();
  if (run.status !== 0) throw new Error(`playwright --list failed: ${JSON.stringify(listing.errors)}`);
  return { tests: testsOf(listing), workers: listing.config.workers };
}

const recorded = () => JSON.parse(readFileSync(here('times.json'), 'utf8'));
const scratch = () => mkdtempSync(join(tmpdir(), 'ks-e2e-split-'));

/** The tests this run is about (all that Playwright lists, or those of KS_E2E_SPECS), and the config's workers. */
function chosen(folder) {
  const { tests, workers } = listed([], join(folder, 'all.json'));
  if (tests.length === 0) throw new Error('playwright lists no test');
  return { tests: only(tests, (process.env.KS_E2E_SPECS ?? '').split(/\s+/).filter(Boolean)), workers };
}

/** The parts, and one line about each: its share of the recorded time on the config's workers. */
function partsFor(count, folder) {
  const { tests, workers } = chosen(folder);
  const parts = plan(tests, recorded(), count);
  const minutes = (part) => (part.seconds / workers / 60).toFixed(1);
  const summary = parts.map(
    (part, index) =>
      `part ${index + 1}: ${part.tests.length} tests, about ${minutes(part)} minutes on ${workers} workers`,
  );
  return { tests, parts, summary: summary.join('\n') };
}

function run(shard) {
  const [, index, count] = /^(\d+)\/(\d+)$/.exec(shard)?.map(Number) ?? [];
  if (!(index >= 1 && index <= count)) throw new Error(`not a part: ${shard}`);
  const folder = scratch();
  const { tests, parts, summary } = partsFor(count, folder);
  const part = parts[index - 1];
  console.log(summary);
  console.log(`this machine runs part ${index} of ${count}: ${part.tests.length} of ${tests.length} tests`);
  // Playwright refuses an empty list, and `plan` has already checked that the other parts hold every test.
  if (part.tests.length === 0) return 0;

  const list = join(folder, 'part.txt');
  writeFileSync(list, `${part.lines.join('\n')}\n`);
  const selected = listed([`--test-list=${list}`], join(folder, 'part.json'));
  assertSameTests(part.tests, selected.tests, 'the list file selects');

  const result = playwright([`--test-list=${list}`, '--reporter=list,json'], join(folder, 'result.json'));
  const ran = testsOf(result.report()).filter((test) => test.ran);
  assertSameTests(part.tests, ran, 'the run has results for');
  console.log(`every one of the ${part.tests.length} tests of this part has a result`);
  return result.status ?? 1;
}

function main([command, ...args]) {
  if (command === 'run') return run(args[0]);
  if (command === 'plan') {
    console.log(partsFor(Number(args[0]), scratch()).summary);
    return 0;
  }
  if (command === 'size') {
    const [seconds, most] = args.map(Number);
    if (!(seconds > 0 && most >= 1)) throw new Error(`not a size: ${args.join(' ')}`);
    const { tests, workers } = chosen(scratch());
    const count = machinesFor(tests, recorded(), workers, seconds, most);
    console.log(JSON.stringify(Array.from({ length: count }, (_, index) => index + 1)));
    return 0;
  }
  if (command === 'record' && args.length > 0) {
    const times = timesFrom(args.map((path) => readFileSync(path, 'utf8')));
    writeFileSync(here('times.json'), `${JSON.stringify(times, null, 2)}\n`);
    console.log(`${Object.keys(times.tests).length} long tests, ${Object.keys(times.files).length} files`);
    return 0;
  }
  console.error('usage: split.mjs run <i/n> | plan <n> | size <seconds> <most> | record <log...>');
  return 2;
}

// Always: a guard that guessed wrong would let a machine pass without running a test.
process.exitCode = main(process.argv.slice(2));
