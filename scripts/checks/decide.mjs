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

/** Tests that reach files by reading them, or a whole route tree: no import graph can relate them. */
const READS_AT_RUN_TIME = /\b(renderRouter|readFileSync|readdirSync|readFile|readdir|require\.context)\s*\(/;
/** A backend test that reads the whole repository's source, the client's included. */
const NAMES_THE_REPOSITORY = /['"`](apps|packages)['"`/]/;
/** A path written out from where the file sits: `'../../design-tokens/fonts'`. */
const WRITTEN_PATH = /['"`]((?:\.\.\/)+[^'"`$]*)/g;
/** Client files that backend tests run by their path, which no manifest says. With what they import, they count for both sides. */
const RUN_BY_BACKEND_TESTS = ['packages/client-core/src/recorder/reel-recorder.ts'];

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

/** The files of this repository that a file imports by a relative path (types alone do not count). */
function importsOf(from, files, read) {
  return [...read(from).matchAll(IMPORT)].flatMap(([, typeOnly, named, called]) => {
    if (typeOnly) return [];
    const base = posix.join(posix.dirname(from), named ?? called);
    return VARIANTS.map((ending) => base + ending).filter((path) => files.has(path));
  });
}

/** For every client file, the client and browser-test files that import it. */
function importersIn(tracked, read) {
  const files = new Set(tracked);
  const importers = new Map();
  for (const from of tracked) {
    if (!from.startsWith(CLIENT) || !/\.[cm]?[jt]sx?$/.test(from) || /\.test\.[^/]+$/.test(from)) continue;
    for (const to of importsOf(from, files, read)) {
      if (!importers.has(to)) importers.set(to, []);
      importers.get(to).push(from);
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

/** Whether a file names a way out of its own package that ends on the client side. */
function pathsReachTheClient(path, text, sides) {
  const client = [...sides].filter(([, side]) => side === 'client').map(([directory]) => `${directory}/`);
  return [...text.matchAll(WRITTEN_PATH)].some(([, written]) => {
    const target = posix.join(posix.dirname(path), written, '/');
    return target === './' || client.some((dir) => dir.startsWith(target) || target.startsWith(dir));
  });
}

/** The backend's tests that can see a client file, so that a change on the client side alone must run them. */
const repositoryScans = (tracked, read, sides) =>
  tracked.filter((path) => {
    if (!path.startsWith('packages/backend/src/') || !path.endsWith('.test.ts')) return false;
    const text = read(path);
    return (NAMES_THE_REPOSITORY.test(text) && READS_AT_RUN_TIME.test(text)) || pathsReachTheClient(path, text, sides);
  });

/** The client files whose change must run the backend side too. */
function runByBackendTests(tracked, read) {
  const files = new Set(tracked);
  const found = new Set(RUN_BY_BACKEND_TESTS.filter((path) => files.has(path)));
  for (const next of found) for (const to of importsOf(next, files, read)) found.add(to);
  return found;
}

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
  const both = runByBackendTests(tracked, read);
  for (const file of files) {
    for (const side of both.has(file) ? ['backend', 'client'] : [sideOf(file, sides)]) by[side].push(file);
  }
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
    outputs.scans = repositoryScans(tracked, read, sides)
      .map((path) => path.slice('packages/backend/'.length))
      .join(' ');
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
