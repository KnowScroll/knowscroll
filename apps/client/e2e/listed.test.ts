import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** `playwright.config.ts` names the browser tests that run. One it doesn't name never runs, and nothing says so. */
it('every browser test is named in the list that runs', () => {
  const list = readFileSync(join(__dirname, 'playwright.config.ts'), 'utf8');
  const tests = readdirSync(__dirname).filter((name) => name.endsWith('.spec.ts'));
  expect(tests.length).toBeGreaterThan(50);
  expect(tests.filter((name) => !list.includes(`'${name}'`))).toEqual([]);
});
