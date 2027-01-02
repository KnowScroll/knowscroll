/**
 * What code computes never depends on the locale of the machine: two devices must agree on every hash, reading time and check.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { checkScroll } from './admission/index.js';
import { canonicalJson, coverOf, readingMinutesOf } from './index.js';
import { MANCHESTER } from './scroll/test-support/manchester.js';

const sourceDirectory = new URL('./', import.meta.url);

/** Replaces `target[key]` and returns the function that puts the original back. */
function replace(target: object, key: string, value: unknown): () => void {
  const original = Object.getOwnPropertyDescriptor(target, key);
  Object.defineProperty(target, key, { value, configurable: true, writable: true });
  return () => {
    if (original === undefined) Reflect.deleteProperty(target, key);
    else Object.defineProperty(target, key, original);
  };
}

/** Replaces every locale-sensitive built-in with one that gives a different answer or throws, then restores them. */
function withHostileLocale<T>(run: () => T): T {
  const hostile = () => {
    throw new Error('a locale-sensitive API was used');
  };
  const restores = [
    replace(Number.prototype, 'toLocaleString', () => '١٢٣٫٤٥'),
    replace(String.prototype, 'localeCompare', hostile),
    replace(String.prototype, 'toLocaleUpperCase', hostile),
    replace(String.prototype, 'toLocaleLowerCase', hostile),
    replace(Array.prototype, 'toLocaleString', hostile),
    replace(Intl, 'NumberFormat', hostile),
    replace(Intl, 'Collator', hostile),
    replace(Intl, 'PluralRules', hostile),
  ];
  try {
    return run();
  } finally {
    for (const restore of restores.reverse()) restore();
  }
}

it('checks a Scroll, hashes it, times it and covers it the same under any locale', () => {
  const answers = () => [
    checkScroll(MANCHESTER).kind,
    canonicalJson(MANCHESTER),
    readingMinutesOf(MANCHESTER),
    coverOf(MANCHESTER),
  ];
  expect(answers()[0]).toBe('valid');
  expect(withHostileLocale(answers)).toEqual(answers());
});

it('uses no locale-sensitive API in the package’s own code', () => {
  const forbidden =
    /\.toLocale\w*\(|\.localeCompare\(|Intl\.(?:NumberFormat|DateTimeFormat|Collator|PluralRules|ListFormat|RelativeTimeFormat|DisplayNames)\b/u;
  const files = readdirSync(sourceDirectory, { recursive: true, encoding: 'utf8' }).filter(
    (file) => file.endsWith('.ts') && !file.endsWith('.test.ts') && !file.includes('test-support'),
  );
  expect(files.length).toBeGreaterThan(30);
  const offenders = files.filter((file) => forbidden.test(readFileSync(new URL(file, sourceDirectory), 'utf8')));
  expect(offenders).toEqual([]);
});
