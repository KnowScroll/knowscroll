import { describe, expect, it } from 'vitest';
import { sequenceEpisodes } from './sequence-episodes.js';

const unit = (assetId: string, part: number) => ({ assetId, assetRevision: 1, kind: 'scroll' as const, part });
const target = { assetId: 'a', assetRevision: 1 };
const noReads = () => Promise.reject(new Error('not read'));

describe('the episodes of a root', () => {
  it('lists a series by part, with what the caller visited and what is gone', async () => {
    const found = await sequenceEpisodes({
      sequence: () =>
        Promise.resolve({ kind: 'series', seriesId: 's', seriesRevision: 1, units: [unit('a', 1), unit('b', 2)] }),
      cards: () => Promise.resolve([{ status: 'unavailable', target }]),
      visited: () => Promise.resolve(new Set(['b'])),
    });
    const gone = { title: 'No longer available', state: 'unavailable' };
    expect(found).toEqual({
      sequence: { kind: 'series', total: 2 },
      episodes: [
        { ...unit('a', 1), ...gone, visited: false },
        { ...unit('b', 2), ...gone, visited: true },
      ],
    });
  });

  it('answers nothing for a revision that does not exist, and reads nothing more', async () => {
    const found = await sequenceEpisodes({
      sequence: () => Promise.resolve(undefined),
      cards: noReads,
      visited: noReads,
    });
    expect(found).toBeUndefined();
  });
});
