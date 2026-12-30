/**
 * The pure part of `split.mjs`: which tests a Playwright report holds, how they are shared out over
 * machines by recorded time, and the check that none is lost or doubled. No files, no processes.
 */
const separator = ' › ';

/** Every test of a Playwright JSON report, with the path that names it: project, file, describes, title. */
export function testsOf(report) {
  const tests = [];
  const walk = (suite, file, describes) => {
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests) {
        const path = [test.projectName, file, ...describes, spec.title];
        tests.push({ path, ran: (test.results ?? []).length > 0 });
      }
    }
    for (const child of suite.suites ?? []) {
      walk(child, file, child.title ? [...describes, child.title] : describes);
    }
  };
  for (const suite of report.suites ?? []) walk(suite, suite.file, []);
  return tests;
}

/** A line of a `--test-list` file; also the key of a test in times.json. */
export function lineOf([project, ...path]) {
  return [`[${project}]`, ...path].join(separator);
}

/** Playwright splits a list line at `›` and trims the pieces, so not every title can be written in one. */
const writable = (title) => title === title.trim() && !/[›\r\n]/.test(title);

/**
 * What the list file names to select a test: the test itself, or the describe or file above the first
 * title that cannot be written. A name also selects everything below it, so those tests stay together.
 */
function unitsOf(tests) {
  const nameable = ({ path }) => {
    const end = path.findIndex((title, index) => index >= 2 && !writable(title));
    return end === -1 ? path : path.slice(0, end);
  };
  const names = new Set(tests.map((test) => JSON.stringify(nameable(test))));
  const units = new Map();
  for (const test of tests) {
    let length = 2;
    while (length < test.path.length && !names.has(JSON.stringify(test.path.slice(0, length)))) length += 1;
    const line = lineOf(test.path.slice(0, length));
    if (!units.has(line)) units.set(line, []);
    units.get(line).push(test);
  }
  return [...units].map(([line, members]) => ({ line, tests: members }));
}

export function secondsOf({ path }, times) {
  return times.tests[lineOf(path)] ?? times.files[lineOf(path.slice(0, 2))] ?? times.default;
}

/** The tests of the named spec files (every test when none is named). A name without tests is an error. */
export function only(tests, specs) {
  if (specs.length === 0) return tests;
  const empty = specs.filter((spec) => !tests.some((test) => test.path[1] === spec));
  if (empty.length > 0) throw new Error(`no test is listed for ${empty.join(', ')}`);
  return tests.filter((test) => specs.includes(test.path[1]));
}

/** As few machines as are each done in about `seconds`: at least one, at most `most`, none of them empty. */
export function machinesFor(tests, times, workers, seconds, most) {
  const total = tests.reduce((sum, test) => sum + secondsOf(test, times), 0);
  return Math.max(1, Math.min(most, unitsOf(tests).length, Math.ceil(total / workers / seconds)));
}

/**
 * Longest first, each to the machine with the least so far. The same input gives the same parts. A machine's workers
 * share its tests one by one, so equal sums are done at the same time, give or take the last test.
 */
export function plan(tests, times, count) {
  const units = unitsOf(tests).map((unit) => ({
    ...unit,
    seconds: unit.tests.reduce((sum, test) => sum + secondsOf(test, times), 0),
  }));
  units.sort((a, b) => b.seconds - a.seconds || (a.line < b.line ? -1 : 1));
  const parts = Array.from({ length: count }, () => ({ lines: [], tests: [], seconds: 0 }));
  for (const unit of units) {
    const part = parts.reduce((least, next) => (next.seconds < least.seconds ? next : least));
    part.lines.push(unit.line);
    part.tests.push(...unit.tests);
    part.seconds += unit.seconds;
  }
  assertSameTests(
    tests,
    parts.flatMap((part) => part.tests),
    'the parts together',
  );
  return parts;
}

/** Throws unless `actual` holds each test of `expected` exactly as often, and nothing else. */
export function assertSameTests(expected, actual, what) {
  const count = new Map();
  for (const { path } of expected) count.set(JSON.stringify(path), (count.get(JSON.stringify(path)) ?? 0) + 1);
  for (const { path } of actual) count.set(JSON.stringify(path), (count.get(JSON.stringify(path)) ?? 0) - 1);
  const wrong = [...count].filter(([, difference]) => difference !== 0);
  if (wrong.length === 0) return;
  const named = wrong
    .slice(0, 20)
    .map(([key, difference]) => `  ${difference > 0 ? 'missing' : 'extra'}: ${lineOf(JSON.parse(key))}`);
  throw new Error(
    `${what}: ${actual.length} tests instead of ${expected.length}, ${wrong.length} differ\n${named.join('\n')}`,
  );
}

/** times.json from list-reporter output: each test over ten seconds, and per file the average of the others. */
export function timesFrom(logs) {
  const seconds = new Map();
  // Colour codes, as the runner writes them or as `gh run view --log` prints them (`^[`).
  const ansi = new RegExp(`(?:${String.fromCharCode(27)}|\\^\\[)\\[[0-9;]*m`, 'g');
  const passed = /[✓✘]\s+\d+ \[([^\]]+)\] › (?:e2e\/)?([^:]+):\d+:\d+ › (.*) \((\d+(?:\.\d+)?)(ms|s|m)\)\s*$/;
  for (const log of logs) {
    for (const line of log.split('\n')) {
      const found = passed.exec(line.replace(ansi, ''));
      if (!found) continue;
      const [, project, file, titles, value, unit] = found;
      const scale = { ms: 0.001, s: 1, m: 60 }[unit];
      seconds.set(lineOf([project, file, titles]), { file: lineOf([project, file]), value: value * scale });
    }
  }
  const round = (value) => Math.round(value * 10) / 10;
  const mean = (values) => round(values.reduce((sum, value) => sum + value, 0) / values.length);
  const files = new Map();
  for (const { file, value } of seconds.values()) {
    if (value <= 10) files.set(file, [...(files.get(file) ?? []), value]);
  }
  const sorted = (entries) => Object.fromEntries(entries.sort(([a], [b]) => (a < b ? -1 : 1)));
  return {
    default: mean([...seconds.values()].map(({ value }) => value)),
    files: sorted([...files].map(([file, values]) => [file, mean(values)])),
    tests: sorted([...seconds].filter(([, { value }]) => value > 10).map(([key, { value }]) => [key, round(value)])),
  };
}
