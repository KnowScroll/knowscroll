import { describe, expect, it } from 'vitest';
import type { RenderScroll } from '../../content/public.js';
import type { PersonalAuthority } from '../../identity/public.js';
import { makeReadExposureDocument } from './read-exposure-document.js';
import type { ReadExposureDocumentPorts } from './ports.js';

const id = (n: number) => `0199a000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const authority: PersonalAuthority = {
  universeId: id(1),
  privacyEpoch: 2,
  actor: { kind: 'account', accountId: id(2) },
};
const document = { schemaVersion: 'scroll-document.v4' } as never;

function read(over: { readonly rendered?: Awaited<ReturnType<RenderScroll>>; readonly audienceHolds?: boolean } = {}) {
  const ports: ReadExposureDocumentPorts = {
    readExposure: () =>
      Promise.resolve({
        kind: 'read',
        exposure: { id: id(10), assetId: id(11), assetRevision: 3, capabilities: { documentSchemas: [] } },
      }),
    renderScroll: () => Promise.resolve(over.rendered ?? { kind: 'rendition', document, degradedEssential: [] }),
    audienceHolds: () => Promise.resolve(over.audienceHolds ?? true),
  };
  return makeReadExposureDocument(ports)(authority, id(10));
}

describe('the document of an exposure', () => {
  it('is the exact revision the exposure holds', async () => {
    expect(await read()).toEqual({
      kind: 'document',
      exposureId: id(10),
      assetId: id(11),
      assetRevision: 3,
      document,
      degradedEssential: [],
    });
  });

  it('is not there for a reader who may no longer read the asset, or for a revision that is gone', async () => {
    const gone = { kind: 'refused', reason: 'exposure_not_found' };
    expect(await read({ audienceHolds: false })).toEqual(gone);
    expect(await read({ rendered: { kind: 'not_found' } })).toEqual(gone);
  });
});
