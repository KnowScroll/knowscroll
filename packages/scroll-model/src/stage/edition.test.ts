import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { z } from '../zod.js';
import { THINGS } from './catalogue/index.js';
import { ADDED, CATALOGUE_EDITION } from './edition.js';
import { editionFor } from '../internal/edition-needed.js';
import { Staging } from './language.js';
import { MANCHESTER_STAGING } from './test-support/manchester.js';

const first = JSON.parse(
  readFileSync(new URL('../../fixtures/catalogue/edition-1.json', import.meta.url), 'utf8'),
) as readonly string[];

/** Every word that a field of the language allows, read from its schema: `light night`. */
function allowed(schema: unknown, field: string): readonly string[] {
  if (Array.isArray(schema)) return schema.flatMap((each) => allowed(each, field));
  if (typeof schema !== 'object' || schema === null) return [];
  const { enum: words, const: word, properties, ...rest } = schema as Record<string, unknown>;
  return [
    ...[...(Array.isArray(words) ? (words as unknown[]) : []), word]
      .filter((each) => typeof each === 'string')
      .map((each) => `${field} ${each}`),
    ...Object.entries(properties ?? {}).flatMap(([name, each]) => allowed(each, name)),
    ...Object.values(rest).flatMap((each) => (typeof each === 'object' ? allowed(each, field) : [])),
  ];
}
const today = new Set([
  ...allowed(z.toJSONSchema(Staging, { io: 'input' }), ''),
  ...Object.entries(THINGS).flatMap(([name, { states, looks = [] }]) => [
    ...states.map((state) => `${name} state ${state}`),
    ...looks.map((look) => `${name} look ${look}`),
  ]),
]);

test('every word a picture can use belongs to an edition, so that an older app is never sent one it does not know', () => {
  const known = new Set([...first, ...ADDED.flat()]);
  expect(
    [...today].filter((word) => !known.has(word)),
    'New words: add them to ADDED in edition.ts as one more list. Before the first app with v4 is out, add them to fixtures/catalogue/edition-1.json',
  ).toEqual([]);
  expect(
    [...known].filter((word) => !today.has(word)),
    'A word went away, and a Scroll that uses it could not be read any more',
  ).toEqual([]);
  expect(CATALOGUE_EDITION).toBe(1 + ADDED.length);
});

test('a picture needs the edition of its newest word, wherever that word stands', () => {
  const staging = Staging.parse(MANCHESTER_STAGING);
  expect(editionFor(staging)).toBe(1);
  const needs = (...added: string[][]) => editionFor(staging, added);
  expect(needs(['is airship'])).toBe(1);
  expect(needs(['is airship'], ['is coach'])).toBe(3);
  expect(needs(['place road'], ['is airship'])).toBe(2);
  for (const word of ['light dusk', 'shot quote', 'as mills', 'weather smoke']) expect(needs([word]), word).toBe(2);
  // A look or a state is a word of its thing: the bank of the sample opens its vault, and no coach does.
  expect(needs(['bank state vault-open'])).toBe(2);
  expect(needs(['coach state vault-open'])).toBe(1);
  expect(needs(['boat look barge'])).toBe(2);
});
