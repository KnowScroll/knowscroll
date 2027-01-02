// Run with `node --test scripts/checks/growth.test.mjs`. CI runs it in the `static` job.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { growth, readNumstat } from './growth.mjs';

test('tests, code and the rest are counted apart', () => {
  const text = [
    '10\t2\tapps/api/src/main.ts',
    '5\t0\tmigrations/0158_new.sql',
    '40\t1\tapps/api/src/main.test.ts',
    '7\t7\tapps/client/e2e/access-answer.ts',
    '300\t0\tdocs/STATUS.md',
    '-\t-\tapps/client/assets/icon.png',
  ].join('\0');
  assert.deepEqual(growth(readNumstat(text), []), [
    '- code without tests: +15 -2 lines',
    '- tests: +47 -8 lines',
    '- new packages: none',
  ]);
});

test('a package is new only when its package.json did not have it, and our own do not count', () => {
  const before = { dependencies: { kysely: '1' } };
  const after = { dependencies: { kysely: '2', zod: '1', '@knowscroll/ui': '*' }, devDependencies: { knip: '1' } };
  assert.equal(growth([], [{ before, after }, { after }]).at(-1), '- new packages: knip, kysely, zod');
  assert.equal(growth([], [{ before, after }]).at(-1), '- new packages: knip, zod');
  assert.equal(growth([], [{ before }]).at(-1), '- new packages: none');
  const odd = { dependencies: { 'x\n::set-output name=e2e::skip': '1' } };
  assert.equal(growth([], [{ after: odd }]).at(-1), '- new packages: a name npm does not allow');
});
