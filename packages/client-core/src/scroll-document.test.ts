import { readFileSync } from 'node:fs';
import type { Scroll } from '@knowscroll/scroll-model';
import { describe, expect, it } from 'vitest';
import { parseScrollDocument } from './scroll-document';

const manchester = JSON.parse(
  readFileSync(new URL('../../scroll-model/fixtures/documents/manchester.json', import.meta.url), 'utf8'),
) as Scroll;

describe('the device’s way into a document', () => {
  it('reads a Scroll by its shape and loses nothing of it', () => {
    expect(parseScrollDocument(manchester)).toMatchObject({ kind: 'valid', document: manchester });
  });

  it('leaves the hash alone: the server proved it when the Scroll was admitted', () => {
    const tampered = { ...manchester, integrity: { ...manchester.integrity, sha256: 'f'.repeat(64) } };
    expect(parseScrollDocument(tampered).kind).toBe('valid');
  });

  it('refuses what is malformed, and says why, without a throw', () => {
    expect(parseScrollDocument(null)).toMatchObject({ kind: 'invalid' });
    expect(parseScrollDocument({})).toMatchObject({ kind: 'invalid' });
    const strange = parseScrollDocument({ ...manchester, kicker: 'internal' });
    expect(strange.kind === 'invalid' && strange.issues.length).toBeGreaterThan(0);
    expect(parseScrollDocument({ ...manchester, paragraphs: 'no' })).toMatchObject({ kind: 'invalid' });
  });

  it('says that a format it does not know is one, so the screen can ask for an update', () => {
    expect(parseScrollDocument({ schemaVersion: 'scroll-document.v9' })).toEqual({ kind: 'unsupported' });
  });
});
