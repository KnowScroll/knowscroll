import { pictureAt, prepareStaging, Staging, STAGE_LANGUAGE_VERSION } from '@knowscroll/scroll-model/stage';
import { MORE_ART } from '@knowscroll/scroll-stage/more-things';
import { frameOf } from '../frame';
import { createCanvasStage } from './canvas-stage';

/** jsdom has no canvas: this one takes every call and counts how often the whole of it was wiped, which each drawing starts with. */
const wiped = jest.fn();
const context: object = new Proxy(() => context, {
  get: (_, name) => (name === 'clearRect' ? wiped : name === 'globalAlpha' ? 1 : context),
  set: () => true,
  apply: () => context,
});
beforeEach(() => {
  wiped.mockClear();
  jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as CanvasRenderingContext2D);
});
afterEach(() => jest.restoreAllMocks());

const staging = Staging.parse({
  language: STAGE_LANGUAGE_VERSION,
  thread: 'it',
  drawings: [],
  stages: [
    {
      kind: 'scene',
      place: 'road',
      light: 'day',
      things: { it: { is: 'coach' } },
      beats: [{ shot: 'alone', p: 'coach', main: 'it' }],
    },
    {
      kind: 'scene',
      place: 'room',
      light: 'day',
      things: { it: { is: 'table' } },
      beats: [{ shot: 'alone', p: 'table', main: 'it' }],
    },
  ],
});
const at = (position: number) => ({ position, share: 0, ground: 400, time: 0 });
const COACH = 1;
const TABLE = 2;

it('leaves the last picture as it is while the drawing of an object is not here, and draws it once it is', () => {
  // Otherwise the test shows nothing: the second picture has the table in it.
  expect(pictureAt(prepareStaging(staging), TABLE).under).toMatchObject({ things: [{ draw: { name: 'table' } }] });
  const canvas = document.createElement('canvas');
  const early = createCanvasStage(canvas, staging, null);
  early.resize(frameOf(360, 692), null);
  expect([early.draw(at(COACH)), wiped.mock.calls.length]).toEqual([true, 1]);
  early.prepare(TABLE);
  expect([early.draw(at(TABLE)), wiped.mock.calls.length]).toEqual([false, 1]);
  const whole = createCanvasStage(canvas, staging, MORE_ART);
  whole.resize(frameOf(360, 692), null);
  expect([whole.draw(at(TABLE)), wiped.mock.calls.length]).toEqual([true, 2]);
});
