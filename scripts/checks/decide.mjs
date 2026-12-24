/**
 * Which checks a pull request needs, from the files it changes. Pure: `plan.mjs` gives it the files.
 *
 * Every file is text, backend side, client side, or unclear. One unclear file means everything. The
 * merge queue runs everything on the commit that lands, so a wrong choice here costs another round
 * through the queue, never an unchecked commit.
 *
 * The result holds only what narrows the run: an output that is not there means "run it all".
 */
import { posix } from 'node:path';

import { AREAS, EVERY_SCREEN, FOLDERS } from './browser-areas.mjs';

const CLIENT = 'apps/client/';
const E2E = `${CLIENT}e2e/`;

/** Text that a test reads, with the side that test is on. `plan.test.mjs` finds any that is missing. */
export const TEXT_READ_BY_TESTS = { 'docs/v2/operations/cutroom-and-spend.md': 'backend' };

/** How the servers are set up. No check reads these; the Caddy policy files, which tests do read, are not here. */
const READ_BY_NO_CHECK = /^ops\/vps\/ansible\/(?!roles\/caddy\/files\/)/;

/** Build, type, test and CI configuration, wherever it sits. */
const CONFIGURATION =
  /(^|\/)(package\.json|tsconfig[^/]*\.json|[^/]*\.config(\.[\w-]+)?\.[cm]?[jt]s|jest\.(setup|resolver)[^/]*|app\.json|nest-cli\.json|kysely-codegen\.json|serve-export\.mjs|split(-plan|\.test)?\.mjs|\.[^/]*rc(\.json)?|\.squawk\.toml)$/;

/** The simulation lab never needs a run when every backend file changed is under one of these. */
const NOT_IN_THE_LAB = [
  'apps/api/',
  'apps/worker/',
  'tests/integration/evaluation/',
  'tests/integration/load/',
  'tests/integration/modules/',
  'tests/integration/release/',
  ...['feedback', 'matchmaker', 'messages', 'notices', 'operator', 'play', 'rooms', 'scenarios', 'social'].map(
    (module) => `packages/backend/src/modules/${module}/`,
  ),
];

/** Tests that reach files by reading them, or a whole route tree: no import graph can relate them. */
const READS_AT_RUN_TIME = /\b(renderRouter|readFileSync|readdirSync|readFile|readdir|require\.context)\s*\(/;
/** A backend test that reads the whole repository's source, the client's included. */
const NAMES_THE_REPOSITORY = /['"`](apps|packages)['"`/]/;

/** Anything else in a file name could break out of a workflow output or a shell word list. */
const PLAIN_PATH = /^[\w@()[\]+./-]+$/;

/** Which side each workspace package is on, from who depends on it. */
export function packageSides(tracked, read) {
  const manifests = tracked
    .filter((path) => path.endsWith('/package.json'))
    .map((path) => ({ directory: posix.dirname(path), ...JSON.parse(read(path)) }));
  const byName = new Map(manifests.map((manifest) => [manifest.name, manifest]));
  const sides = new Map(manifests.map((manifest) => [manifest.directory, new Set()]));
  const visit = (manifest, side) => {
    if (sides.get(manifest.directory).has(side)) return;
    sides.get(manifest.directory).add(side);
    const needs = { ...manifest.dependencies, ...manifest.devDependencies, ...manifest.peerDependencies };
    for (const name of Object.keys(needs)) if (byName.has(name)) visit(byName.get(name), side);
  };
  for (const manifest of manifests) {
    if (manifest.directory === 'apps/client') visit(manifest, 'client');
    else if (/^(apps|tests)\//.test(manifest.directory)) visit(manifest, 'backend');
  }
  return new Map([...sides].map(([directory, found]) => [directory, found.size === 1 ? [...found][0] : 'shared']));
}

export function sideOf(path, sides) {
  if (TEXT_READ_BY_TESTS[path]) return TEXT_READ_BY_TESTS[path];
  if (path.endsWith('.md') || path.startsWith('docs/') || READ_BY_NO_CHECK.test(path)) return 'text';
  if (CONFIGURATION.test(path)) return 'unclear';
  const directory = [...sides.keys()].find((candidate) => path.startsWith(`${candidate}/`));
  const side = sides.get(directory);
  return side === 'backend' || side === 'client' ? side : 'unclear';
}

/** `features/rooms`, `app/(tabs)/account`, `platform`: the unit the browser map speaks of. */
function folderOf(path) {
  const parts = path.slice(CLIENT.length).split('/').slice(0, -1);
  return parts.slice(0, parts[1] === '(tabs)' ? 3 : 2).join('/');
}

const IMPORT =
  /(?:^|\n)\s*(?:import|export)\s+(type\s+)?(?:[^;'"]*?\sfrom\s+)?['"](\.[^'"]+)['"]|\b(?:import|require)\(\s*['"](\.[^'"]+)['"]\s*\)/g;
const VARIANTS = ['', '.ts', '.tsx', '.web.ts', '.web.tsx', '.native.ts', '.native.tsx', '/index.ts', '/index.tsx'];

/** For every client file, the client and browser-test files that import it (types alone do not count). */
function importersIn(tracked, read) {
  const files = new Set(tracked);
  const importers = new Map();
  for (const from of tracked) {
    if (!from.startsWith(CLIENT) || !/\.[cm]?[jt]sx?$/.test(from) || /\.test\.[^/]+$/.test(from)) continue;
    for (const [, typeOnly, named, called] of read(from).matchAll(IMPORT)) {
      if (typeOnly) continue;
      const base = posix.join(posix.dirname(from), named ?? called);
      for (const to of VARIANTS.map((ending) => base + ending).filter((path) => files.has(path))) {
        if (!importers.has(to)) importers.set(to, []);
        importers.get(to).push(from);
      }
    }
  }
  return importers;
}

function reachedFrom(file, importers) {
  const seen = new Set([file]);
  for (const next of seen) for (const from of importers.get(next) ?? []) seen.add(from);
  return [...seen];
}

const specName = (path) => (path.startsWith(E2E) && path.endsWith('.spec.ts') ? path.slice(E2E.length) : null);

/**
 * The specs one changed client file needs, or `null` for all of them. `add` takes the area's name
 * prefixes.
 */
function specsFor(file, { tracked, importers }, add) {
  if (!file.startsWith(CLIENT)) return null;
  // Neither a component test nor a native flow is part of the web export.
  if (/\.test\.(tsx?|mjs)$/.test(file) || file.startsWith(`${CLIENT}maestro/`)) return [];
  const reached = reachedFrom(file, importers);
  const specs = reached.map(specName).filter(Boolean);
  if (file.startsWith(E2E)) {
    if (specName(file)) return tracked.includes(file) ? specs : [];
    // A helper or a fixture runs its users; one that nothing imports could be used any way at all.
    return specs.length > 0 ? specs : null;
  }
  if (!FOLDERS[folderOf(file)] || reached.includes(`${CLIENT}app/_layout.tsx`)) return null;
  for (const path of reached) {
    const areas = path.startsWith(E2E) ? [] : (FOLDERS[folderOf(path)] ?? []);
    for (const area of areas) if (area !== 'gallery' || path === file) add(AREAS[area]);
  }
  add(EVERY_SCREEN);
  return specs;
}

/** The spec files a set of client files needs; `null` means every test. */
export function browserSpecs(files, tracked, read) {
  const context = { tracked, importers: importersIn(tracked, read) };
  const all = tracked.map(specName).filter(Boolean);
  const chosen = new Set();
  const prefixes = new Set();
  for (const file of files) {
    const specs = specsFor(file, context, (names) => names.forEach((name) => prefixes.add(name)));
    if (specs === null) return null;
    for (const spec of specs) chosen.add(spec);
  }
  for (const spec of all) if ([...prefixes].some((prefix) => spec.startsWith(prefix))) chosen.add(spec);
  return [...chosen].sort();
}

/**
 * What jest can narrow to with `--findRelatedTests`, on how many machines; `null` means every
 * component test. A shared package, a deleted file or an asset is beyond its graph.
 */
export function componentTests(files, tracked, read) {
  if (!files.every((file) => file.startsWith(CLIENT))) return null;
  const changed = files.filter((file) => !file.startsWith(E2E) && !file.startsWith(`${CLIENT}maestro/`));
  if (!changed.every((file) => /\.tsx?$/.test(file) && tracked.includes(file)) || changed.length > 200) return null;
  const readers = tracked.filter(
    (path) => path.startsWith(CLIENT) && /\.test\.tsx?$/.test(path) && READS_AT_RUN_TIME.test(read(path)),
  );
  const wide = changed.length > 20 || changed.some((file) => !/\.test\./.test(file) && !FOLDERS[folderOf(file)]);
  return {
    files: [...new Set([...changed, ...readers])].map((path) => path.slice(CLIENT.length)).sort(),
    machines: wide ? 3 : 1,
  };
}

const repositoryScans = (tracked, read) =>
  tracked.filter((path) => {
    if (!path.startsWith('packages/backend/src/') || !path.endsWith('.test.ts')) return false;
    const text = read(path);
    return NAMES_THE_REPOSITORY.test(text) && READS_AT_RUN_TIME.test(text);
  });

const named = (files) => `${files.slice(0, 5).join(', ')}${files.length > 5 ? `, and ${files.length - 5} more` : ''}`;

const everything = (why) => ({ level: 'everything', why: [why], outputs: {} });

/** The rows of the client tests' matrix when jest is narrowed. */
const relatedMatrix = (machines) =>
  Array.from({ length: machines }, (_, index) => ({
    part: machines === 1 ? 'components, related' : `components, related ${index + 1} of ${machines}`,
    shard: `${index + 1}/${machines}`,
  }));

export function decide({ files, tracked, read }) {
  if (files.length === 0) return everything('no changed file was listed');
  const odd = files.filter((file) => !PLAIN_PATH.test(file));
  if (odd.length > 0) return everything(`${odd.length} changed file names hold unusual characters`);

  const sides = packageSides(tracked, read);
  const by = { text: [], backend: [], client: [], unclear: [] };
  for (const file of files) by[sideOf(file, sides)].push(file);
  if (by.unclear.length > 0) {
    return everything(`shared by both sides, configuration, or a path no rule knows: ${named(by.unclear)}`);
  }

  const backend = by.backend.length > 0;
  const client = by.client.length > 0;
  const level = backend && client ? 'backend and client' : backend ? 'backend' : client ? 'client' : 'text';
  const why = [
    backend && `backend side: ${named(by.backend)}`,
    client && `client side: ${named(by.client)}`,
    by.text.length > 0 && `text: ${named(by.text)}`,
  ].filter(Boolean);
  const outputs = {};
  const skip = (...jobs) => jobs.forEach((job) => (outputs[job] = 'skip'));

  if (level === 'text') {
    outputs.static = 'format';
    skip('backend', 'simulation', 'build', 'release', 'client', 'e2e');
    return { level, why, outputs };
  }

  if (!backend) {
    skip('simulation', 'build', 'release');
    outputs.backend = 'scans';
    outputs.backend_matrix = JSON.stringify([{ part: 'repository scans' }]);
    outputs.scans = repositoryScans(tracked, read)
      .map((path) => path.slice('packages/backend/'.length))
      .join(' ');
  } else if (by.backend.every((file) => NOT_IN_THE_LAB.some((prefix) => file.startsWith(prefix)))) {
    skip('simulation');
    why.push('no simulation: the lab does not exercise what changed');
  }

  if (!client) {
    skip('client', 'e2e');
    return { level, why, outputs };
  }
  const component = componentTests(by.client, tracked, read);
  if (component) {
    outputs.client_matrix = JSON.stringify(relatedMatrix(component.machines));
    outputs.component_files = component.files.join(' ');
  }
  const specs = browserSpecs(by.client, tracked, read);
  if (specs?.length === 0) skip('e2e');
  else if (specs) outputs.e2e_specs = specs.join(' ');
  return { level, why, outputs };
}
