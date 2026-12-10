import { describe, expect, it, vi } from 'vitest';
import { LIVE_PICTURE_KIT_VERSION, type LivePicture } from '@knowscroll/scroll-model';
import type { ReadLivePictures, ReadRevisionTopics, RenderScroll } from '../../content/public.js';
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

function ports(
  topics: Awaited<ReturnType<ReadRevisionTopics>>,
  rendered?: Awaited<ReturnType<RenderScroll>>,
  capabilities: unknown = { documentSchemas: [] },
) {
  const readTopics = vi.fn<ReadRevisionTopics>(() => Promise.resolve(topics));
  const built: ReadExposureDocumentPorts = {
    readExposure: () =>
      Promise.resolve({
        kind: 'read',
        exposure: { id: id(10), assetId: id(11), assetRevision: 3, capabilities },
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

describe('the live code pictures of a read exposure document (#895, D-477)', () => {
  const live: LivePicture = { pictureId: 'orbit', program: 'kit.finish(300);', kitVersion: LIVE_PICTURE_KIT_VERSION };
  const withLive = (
    capabilities: unknown,
    programs: readonly LivePicture[] = [live],
    rendered?: Awaited<ReturnType<RenderScroll>>,
  ) => {
    const { built } = ports([], rendered, capabilities);
    const readLivePictures = vi.fn<ReadLivePictures>(() => Promise.resolve(programs));
    return { built: { ...built, readLivePictures }, readLivePictures };
  };

  it('are sent to a client that declared the capability, for the exact revision the exposure holds', async () => {
    const { built, readLivePictures } = withLive({ documentSchemas: [], livePictures: 1 });
    const result = await makeReadExposureDocument(built)(authority, id(10));
    expect(result).toMatchObject({ kind: 'document', livePictures: [live] });
    expect(readLivePictures).toHaveBeenCalledExactlyOnceWith({ assetId: id(11), assetRevision: 3 });
  });

  it('are never read, let alone sent, to a client that did not declare it', async () => {
    for (const capabilities of [
      { documentSchemas: [] },
      { documentSchemas: [], livePictures: 2 },
      'x',
      null,
      undefined,
    ]) {
      const { built, readLivePictures } = withLive(capabilities);
      const result = await makeReadExposureDocument(built)(authority, id(10));
      expect(result.kind).toBe('document');
      expect(result).not.toHaveProperty('livePictures');
      expect(readLivePictures).not.toHaveBeenCalled();
    }
  });

  it('are not part of a world whose switch is off: with no port nothing is read and nothing is sent', async () => {
    const { built } = ports([], undefined, { documentSchemas: [], livePictures: 1 });
    const result = await makeReadExposureDocument(built)(authority, id(10));
    expect(result.kind).toBe('document');
    expect(result).not.toHaveProperty('livePictures');
  });

  it('are absent, not an empty list, for a revision that has none, and are not read for a document that cannot be served', async () => {
    const none = withLive({ documentSchemas: [], livePictures: 1 }, []);
    expect(await makeReadExposureDocument(none.built)(authority, id(10))).not.toHaveProperty('livePictures');
    const refused = withLive({ documentSchemas: [], livePictures: 1 }, [live], { kind: 'not_found' });
    expect(await makeReadExposureDocument(refused.built)(authority, id(10))).toMatchObject({ kind: 'refused' });
    expect(refused.readLivePictures).not.toHaveBeenCalled();
  });
});
