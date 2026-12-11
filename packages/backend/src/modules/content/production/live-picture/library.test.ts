import { describe, expect, it } from 'vitest';
import { checkLiveProgram } from '../../domain/live-picture/program-check.js';
import { nearestExamples, type WriteSample } from '../../domain/live-picture/request.js';
import { LIVE_PICTURE_GATE } from '../../domain/live-picture/judge.js';
import { LIVE_PICTURE_LIBRARY } from './library.js';
import file from '../../fixtures/live-picture-library/programs.json' with { type: 'json' };

describe('the example library', () => {
  it('is a labelled fixture: examples for a request, never product content', () => {
    expect(file.label).toMatch(/never stored, served or shown to a reader, and not product content/u);
    expect(LIVE_PICTURE_LIBRARY.length).toBeGreaterThanOrEqual(6);
  });

  it('holds only programs the store would accept and a strict judge passed at the gate or above', () => {
    for (const entry of LIVE_PICTURE_LIBRARY) {
      expect(checkLiveProgram(entry.code), entry.key).toEqual({ ok: true });
      expect(entry.judgeTotal, entry.key).toBeGreaterThanOrEqual(LIVE_PICTURE_GATE);
      expect(entry.states.length, entry.key).toBeGreaterThan(1);
      expect(entry.paragraphs.length, entry.key).toBe(entry.states.length);
    }
    expect(new Set(LIVE_PICTURE_LIBRARY.map((entry) => entry.key)).size).toBe(LIVE_PICTURE_LIBRARY.length);
  });

  it('gives a picture about a heartbeat the heart’s program, and two examples, never one of its own essay', () => {
    const sample: WriteSample = {
      scroll: 'How the chambers of the heart fill and empty with each beat',
      picture: {
        id: 'p1',
        kind: 'cycle',
        items: [{ label: 'Atria fill' }, { label: 'Ventricles contract' }, { label: 'Valves close' }],
      },
      steps: [
        {
          paragraph: 'The atria fill with blood, then the ventricles contract and the valves close.',
          state: {},
          links: [],
        },
      ],
    };
    const near = nearestExamples(sample, LIVE_PICTURE_LIBRARY);
    expect(near).toHaveLength(2);
    expect(near[0]?.key).toBe('heart');
    const own = LIVE_PICTURE_LIBRARY.find((entry) => entry.key === 'heart');
    expect(
      nearestExamples({ ...sample, scroll: own?.essay ?? '' }, LIVE_PICTURE_LIBRARY).map((entry) => entry.key),
    ).not.toContain('heart');
  });
});
