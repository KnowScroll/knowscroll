import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ExposureDocumentResponseSchema } from './index.js';

/** scroll-model's labelled CI fixtures. Not product content. */
const fixture = (name: string): { [key: string]: unknown } =>
  JSON.parse(readFileSync(new URL(`../../scroll-model/fixtures/documents/${name}.json`, import.meta.url), 'utf8')) as {
    [key: string]: unknown;
  };

const response = (document: unknown) => ({
  exposureId: '0199f0a0-0000-7000-8000-000000000001',
  assetId: '0199f0a0-0000-7000-8000-000000000002',
  assetRevision: 1,
  document,
  degradedEssential: [],
});

describe('the served document of an exposure', () => {
  it('accepts a Scroll, whole', () => {
    const document = fixture('manchester');
    expect(ExposureDocumentResponseSchema.parse(response(document)).document).toMatchObject(document);
  });

  it('does not strip or admit anything: an unknown field is refused, not dropped, and so is another format', () => {
    const document = fixture('manchester');
    for (const wrong of [
      { ...document, claims: ['secret'] },
      { ...document, schemaVersion: 'scroll-document.v3' },
    ])
      expect(ExposureDocumentResponseSchema.safeParse(response(wrong)).success).toBe(false);
  });
});
