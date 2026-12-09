import { describe, expect, it, vi } from 'vitest';
import type { ReadRevisionTopics, RenderScroll } from '../../content/public.js';
import type { PersonalAuthority } from '../../identity/public.js';
import { makeReadExposureDocument } from './read-exposure-document.js';
import type { ReadExposureDocumentPorts } from './ports.js';

const id = (n: number) => `0199a000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const authority: PersonalAuthority = {
  universeId: id(1),
  privacyEpoch: 2,
  actor: { kind: 'account', accountId: id(2) },
};
const document = { schemaVersion: 'scroll-document.v3' } as never;

function ports(topics: Awaited<ReturnType<ReadRevisionTopics>>, rendered?: Awaited<ReturnType<RenderScroll>>) {
  const readTopics = vi.fn<ReadRevisionTopics>(() => Promise.resolve(topics));
  const built: ReadExposureDocumentPorts = {
    readExposure: () =>
      Promise.resolve({
        kind: 'read',
        exposure: { id: id(10), assetId: id(11), assetRevision: 3, capabilities: { documentSchemas: [] } },
      }),
    renderScroll: () => Promise.resolve(rendered ?? { kind: 'rendition', document, degradedEssential: [] }),
    readTopics,
    audienceHolds: () => Promise.resolve(true),
  };
  return { built, readTopics };
}

describe('the picture style of a read exposure document', () => {
  it('is the style of the Scroll primary topic, read for that exact revision', async () => {
    const { built, readTopics } = ports([
      { topicId: 'space.stars', role: 'supporting', weight: 0.8 },
      { topicId: 'earth.seasons', role: 'primary', weight: 0.2 },
    ]);
    const result = await makeReadExposureDocument(built)(authority, id(10));
    expect(result).toMatchObject({ kind: 'document', exposureId: id(10), pictureStyle: 'notebook' });
    expect(readTopics).toHaveBeenCalledExactlyOnceWith({ assetId: id(11), assetRevision: 3 });
  });

  it('follows the heaviest topic when none is primary', async () => {
    const { built } = ports([
      { topicId: 'earth.tides', role: 'supporting', weight: 0.3 },
      { topicId: 'space.black-holes', role: 'incidental', weight: 0.6 },
    ]);
    expect(await makeReadExposureDocument(built)(authority, id(10))).toMatchObject({ pictureStyle: 'chalk' });
  });

  it('gives a topic that grew since the table a stable style that suits its system', async () => {
    const { built } = ports([{ topicId: 'computing.databases', role: 'primary', weight: 1 }]);
    const first = await makeReadExposureDocument(built)(authority, id(10));
    const second = await makeReadExposureDocument(built)(authority, id(10));
    expect(first).toMatchObject({ pictureStyle: 'riso' });
    expect(second).toEqual(first);
  });

  it('is absent for a Scroll with no topic', async () => {
    const { built } = ports([]);
    const result = await makeReadExposureDocument(built)(authority, id(10));
    expect(result.kind).toBe('document');
    expect(result).not.toHaveProperty('pictureStyle');
  });

  it('reads no topics for a document that cannot be served', async () => {
    const { built, readTopics } = ports([], { kind: 'not_found' });
    expect(await makeReadExposureDocument(built)(authority, id(10))).toEqual({
      kind: 'refused',
      reason: 'exposure_not_found',
    });
    expect(readTopics).not.toHaveBeenCalled();
  });
});
