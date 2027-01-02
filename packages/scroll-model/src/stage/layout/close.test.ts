import { describe, expect, it } from 'vitest';
import { THINGS } from '../catalogue/index.js';
import { describeStaging } from '../describe.js';
import { Staging } from '../language.js';
import { STAGE_WIDTH } from './measure.js';
import { pictureAt, prepareStaging } from './picture.js';

const { size, wideWhen = {}, parts = {} } = THINGS.person;
const close = (state: string, part?: string): Staging =>
  Staging.parse({
    language: 'stage-language.v1',
    thread: 'one',
    drawings: [],
    stages: [
      {
        kind: 'scene',
        place: 'bedroom',
        light: 'day',
        things: { one: { is: 'person', state } },
        beats: [{ p: 'p1', shot: 'close', main: 'one', ...(part === undefined ? {} : { part }) }],
      },
    ],
  });
/** How near the picture comes, and how far the room of the person reaches from side to side in it. */
function seen(state: string, part?: string) {
  const { under } = pictureAt(prepareStaging(close(state, part)), 1);
  if (under.kind !== 'scene') throw new Error('no scene');
  const { camera, things } = under;
  const [one] = things;
  if (one === undefined) throw new Error('nobody there');
  const half = ((wideWhen[state] ?? size[0]) * one.scale) / 2;
  const at = (x: number): number => (x - camera.x) * camera.zoom + STAGE_WIDTH / 2;
  return { zoom: camera.zoom, left: at(one.x - half), right: at(one.x + half) };
}

describe('a close look at somebody', () => {
  it('goes to the part of somebody who stands or sits', () => {
    for (const state of ['standing', 'sitting']) expect(seen(state, 'face').zoom, state).toBeGreaterThan(2);
  });
  it('shows all of somebody who lies, falls or bends, whose face is not where it is on others', () => {
    for (const state of Object.keys(wideWhen))
      for (const part of [undefined, ...Object.keys(parts)]) {
        const { zoom, left, right } = seen(state, part);
        expect(zoom, `${state} ${String(part)}`).toBeGreaterThan(1.2);
        expect(left, `${state} ${String(part)}`).toBeGreaterThanOrEqual(0);
        expect(right, `${state} ${String(part)}`).toBeLessThanOrEqual(STAGE_WIDTH);
      }
  });
  it('is told as what is seen', () => {
    expect(describeStaging(close('standing', 'face')).p1).toContain('close up, the face of a man');
    expect(describeStaging(close('asleep', 'face')).p1).toContain('close up, a man');
  });
});
