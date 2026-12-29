import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (name: string) => readFileSync(join(__dirname, name), 'utf8');

/**
 * `playwright.config.ts` runs every `*.spec.ts`: it names the gallery export's specs and runs the
 * rest against production. Two things could still go quiet: a gallery spec renamed but not in that
 * list (it would run against the wrong export), and browser tests in a file that is not named
 * `*.spec.ts` (they would never run).
 */
it('every browser test file runs, and against the export it was written for', () => {
  const files = readdirSync(__dirname).filter((name) => /\.[cm]?[jt]sx?$/.test(name));
  expect(files.filter((name) => name.endsWith('.spec.ts')).length).toBeGreaterThan(50);

  const gallery = [...read('playwright.config.ts').matchAll(/'([\w-]+\.spec\.ts)'/g)].map((match) => match[1] ?? '');
  expect(gallery).toEqual([
    'gallery-smoke.spec.ts',
    'gallery-story-fit.spec.ts',
    'space-gallery.spec.ts',
    'talk-gallery.spec.ts',
  ]);
  expect(gallery.filter((name) => !existsSync(join(__dirname, name)))).toEqual([]);

  // `split.test.mjs` is Node's own test runner; checks.yml names it.
  const declaring = files.filter((name) => name !== 'split.test.mjs' && /^test(\.\w+)*\(/m.test(read(name)));
  expect(declaring.filter((name) => !name.endsWith('.spec.ts'))).toEqual([]);
});
