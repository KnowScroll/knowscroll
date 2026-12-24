// Counts the fixed waits in tests and refuses a file whose count differs from the committed one. The
// committed count is only ever lowered, so the number only goes down. A fixed wait is too long on a fast machine and too short on a busy one.
//
//   node scripts/fixed-waits.mjs           check (CI)
//   node scripts/fixed-waits.mjs --write   lower the baseline after removing waits (commit it)
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const BASELINE = 'scripts/fixed-waits.json';
const TEST_FILE = /(\.(test|spec)\.tsx?$)|^apps\/client\/e2e\/.*\.ts$|^tests\/.*\.ts$/;
// A delay of 0, or none, only yields to the event loop and is not counted.
const DELAY = String.raw`,(?!\s*0\s*[,)])`;
// A hand-made sleep: new Promise((resolve) => setTimeout(resolve, 20)), with or without `reject`, and
// with the call wrapped: setTimeout(() => resolve(), 20).
const SLEEP = new RegExp(
  String.raw`new Promise(?:<[^>]*>)?\(\s*\(?\s*(\w+)\s*(?:,\s*\w+\s*)?\)?\s*=>\s*\{?\s*` +
    String.raw`(?:(?:globalThis|window)\.)?setTimeout\(\s*` +
    String.raw`(?:\1|\(\s*\)\s*=>\s*\{?\s*\1\((?:[^()]|\([^()]*\))*\)\s*;?\s*\}?)\s*` +
    DELAY,
  'g',
);
// Playwright, and the hand-made sleep.
const WAITS = [/\bwaitForTimeout\(/g, SLEEP];

/** Calls of Node's ready-made sleep, under whatever name the file imported it. */
function timerPromises(text) {
  const imports = text.matchAll(/import\s+(\{[^}]*\}|(?:\*\s+as\s+)?\w+)\s+from\s+['"](?:node:)?timers\/promises['"]/g);
  return [...imports].flatMap(([, clause]) => {
    if (!clause.startsWith('{')) return [clause.split(/\s+/).at(-1) + String.raw`\.setTimeout`];
    const named = /\bsetTimeout\b(?:\s+as\s+(\w+))?/.exec(clause);
    return named ? [named[1] ?? 'setTimeout'] : [];
  });
}

const ADVICE = `Wait for the thing itself, not for a length of time:
  browser  await expect(locator).toBeVisible()   await expect.poll(() => value).toBe(expected)
  Jest     await screen.findByText(...)          await waitFor(() => expect(...))
  Vitest   await vi.waitFor(() => expect(...))
  a timer  jest.useFakeTimers() / vi.useFakeTimers(), then advance the clock`;

export function countWaits(text) {
  const imported = timerPromises(text).map(
    (name) => new RegExp(String.raw`(?<![.\w])${name}\(\s*(?!0\s*[,)])[^\s)]`, 'g'),
  );
  return [...WAITS, ...imported].reduce((total, pattern) => total + (text.match(pattern)?.length ?? 0), 0);
}

/** `{ path: count }` for the test files that have at least one fixed wait. */
export function countsIn(root) {
  const listed = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  });
  const paths = listed.split('\0').filter((path) => TEST_FILE.test(path) && existsSync(resolve(root, path)));
  const counted = paths.sort().map((path) => [path, countWaits(readFileSync(resolve(root, path), 'utf8'))]);
  return Object.fromEntries(counted.filter(([, count]) => count > 0));
}

export function compare(counts, baseline) {
  const paths = [...new Set([...Object.keys(baseline), ...Object.keys(counts)])].sort();
  const changes = paths.map((path) => ({ path, now: counts[path] ?? 0, allowed: baseline[path] ?? 0 }));
  return {
    over: changes.filter((change) => change.now > change.allowed),
    under: changes.filter((change) => change.now < change.allowed),
  };
}

const describe = (changes) => changes.map(({ path, now, allowed }) => `  ${path}: ${now} (baseline ${allowed})`);
const sum = (counts) => Object.values(counts).reduce((total, count) => total + count, 0);

/** Returns the exit code. `--write` creates a missing baseline, and afterwards only lowers it. */
export function main(root, args, print = console.log) {
  const file = resolve(root, BASELINE);
  const counts = countsIn(root);
  const exists = existsSync(file);
  const { over, under } = compare(counts, exists ? JSON.parse(readFileSync(file, 'utf8')) : {});
  const write = args.includes('--write');
  if (over.length && (exists || !write)) {
    print(['More fixed waits than before:', ...describe(over), '', ADVICE].join('\n'));
    print(`\nIf a file was only renamed, rename its line in ${BASELINE} by hand.`);
    return 1;
  }
  if (write) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(counts, null, 2) + '\n');
    print(`Wrote ${BASELINE}: ${sum(counts)} fixed waits.`);
  } else if (under.length) {
    // A count left too high would let the removed waits come back.
    print(['Fewer fixed waits than the baseline:', ...describe(under), ''].join('\n'));
    print('Good. Now lower the baseline with --write and commit it: node scripts/fixed-waits.mjs --write');
    return 1;
  } else print(`Fixed waits: ${sum(counts)}, none added.`);
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = main(fileURLToPath(new URL('..', import.meta.url)), process.argv.slice(2));
}
