import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

/**
 * three.js loads only when the Universe draws (#950). Metro's chunking puts any module that two lazy chunks share into
 * `__common`, which every first visit downloads, so three.js has to have one owner: `universe-gl.ts`, the one door the
 * loaders import on demand. This reads the source (a property of the import graph, not a size) and holds three rules:
 * the first screens' own imports never reach three.js; the door does; and every on-demand import that reaches it is
 * the door (a type import is erased and costs nothing).
 */

const clientRoot = resolve(__dirname, '../../..');
const door = resolve(__dirname, 'universe-gl.ts');
const SKIPPED = new Set(['node_modules', 'dist', 'dist-gallery', 'e2e', '.expo', 'coverage']);

const isSource = (file: string): boolean =>
  /\.(ts|tsx)$/.test(file) && !/\.(test|spec)\.(ts|tsx)$/.test(file) && !file.endsWith('.d.ts');

function sourceFiles(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    if (SKIPPED.has(name)) return [];
    const path = join(directory, name);
    return statSync(path).isDirectory() ? sourceFiles(path) : isSource(path) ? [path] : [];
  });
}

/** The specifiers a file loads at runtime: `import`/`export … from` and bare `import '…'`, never `import type`. */
function runtimeSpecifiers(text: string): string[] {
  const found: string[] = [];
  const from = /\b(?:import|export)\s+(type\s+)?(?:[^;'"`]*?\s)?from\s*['"]([^'"]+)['"]/g;
  for (const match of text.matchAll(from)) if (match[1] === undefined) found.push(match[2]!);
  for (const match of text.matchAll(/^\s*import\s*['"]([^'"]+)['"]/gm)) found.push(match[1]!);
  return found;
}

function resolveLocal(from: string, specifier: string): string | null {
  if (!specifier.startsWith('.')) return null;
  const base = resolve(dirname(from), specifier.replace(/\.js$/, ''));
  for (const candidate of [`${base}.ts`, `${base}.tsx`, join(base, 'index.ts'), join(base, 'index.tsx')]) {
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

const files = sourceFiles(clientRoot);
const edges = new Map<string, string[]>(
  files.map((file) => [
    file,
    runtimeSpecifiers(readFileSync(file, 'utf8')).flatMap((specifier) => resolveLocal(file, specifier) ?? []),
  ]),
);
const importsThree = (file: string): boolean =>
  runtimeSpecifiers(readFileSync(file, 'utf8')).some(
    (specifier) => specifier === 'three' || specifier.startsWith('@react-three/'),
  );

/** What a file loads on demand: `import('…')`, which Metro makes a chunk of its own. */
function dynamicTargets(file: string): string[] {
  const text = readFileSync(file, 'utf8');
  return [...text.matchAll(/\bimport\(\s*['"]([^'"]+)['"]\s*\)/g)].flatMap(
    (match) => resolveLocal(file, match[1]!) ?? [],
  );
}

/** Every file a start file loads at once (static imports only), the start file included. */
function closure(starts: readonly string[]): Set<string> {
  const seen = new Set<string>();
  const queue = [...starts];
  for (let file = queue.pop(); file !== undefined; file = queue.pop()) {
    if (seen.has(file)) continue;
    seen.add(file);
    queue.push(...(edges.get(file) ?? []));
  }
  return seen;
}

const reachesThree = (file: string): boolean => [...closure([file])].some(importsThree);
const shown = (paths: readonly string[]): string[] => paths.map((path) => relative(clientRoot, path)).sort();

describe('three.js stays out of the first download', () => {
  it('finds the door, and the door reaches three.js', () => {
    expect(files).toContain(door);
    expect(files.filter(importsThree).length).toBeGreaterThan(10);
    expect(reachesThree(door)).toBe(true);
  });

  it('is not reached by anything the routes load at once', () => {
    const eager = closure(files.filter((file) => file.startsWith(join(clientRoot, 'app'))));
    expect(shown([...eager].filter(importsThree))).toEqual([]);
    expect(eager.has(door)).toBe(false);
  });

  it('is loaded on demand only through the door', () => {
    const doors = files.flatMap((file) =>
      dynamicTargets(file).filter((target) => target !== door && reachesThree(target)),
    );
    expect(shown(doors)).toEqual([]);
  });
});
