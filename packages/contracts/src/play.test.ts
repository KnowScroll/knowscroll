import { describe, expect, it } from 'vitest';
import { EarnedLandmarkSchema, ReadLandmarksResponseSchema, apiContract, playContract } from './index.js';

// Synthetic wire fixtures only.
const id = (n: number) => `019b7dc2-83fe-7000-8000-${String(n).padStart(12, '0')}`;

describe('what a person earned', () => {
  it('is read by two routes, both under /v1/play, and nothing adds to it', () => {
    expect(Object.keys(apiContract.play).sort()).toEqual(['readLandmarks', 'readOrbit']);
    expect(playContract.readLandmarks['~orpc'].route.path).toBe('/v1/play/landmarks/read');
    expect(playContract.readOrbit['~orpc'].route.path).toBe('/v1/play/orbit/read');
  });

  it('is a landmark with a gold or a plain finish and no points', () => {
    const earned = { key: 'the-leaning-axis', name: 'The Leaning Axis', tier: 'gold' };
    expect(EarnedLandmarkSchema.parse(earned)).toEqual(earned);
    for (const tier of ['silver', 'GOLD', ''])
      expect(EarnedLandmarkSchema.safeParse({ ...earned, tier }).success).toBe(false);
    expect(EarnedLandmarkSchema.safeParse({ ...earned, points: 9 }).success).toBe(false);
  });
});

describe('the list of landmarks', () => {
  it('is their own, newest first, with the finish and the day, and no score', () => {
    const entry = {
      assetId: id(2),
      revision: 3,
      key: 'the-leaning-axis',
      name: 'The Leaning Axis',
      tier: 'plain',
      earnedAt: '2026-10-31T10:00:00.000Z',
    };
    expect(ReadLandmarksResponseSchema.parse({ landmarks: [entry] })).toEqual({ landmarks: [entry] });
    expect(ReadLandmarksResponseSchema.safeParse({ landmarks: [{ ...entry, sparks: 3 }] }).success).toBe(false);
    expect(ReadLandmarksResponseSchema.safeParse({ landmarks: [], total: 1 }).success).toBe(false);
  });
});
