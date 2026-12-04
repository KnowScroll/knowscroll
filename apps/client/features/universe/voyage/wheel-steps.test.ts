import { PINCH_STEP } from './pinch-gesture';
import {
  FIRST_STOP,
  isNotch,
  NEXT_STOP,
  pinchStops,
  STOP_SPAN,
  stopsOfTurn,
  turnForStop,
  wheelTurn,
} from './wheel-steps';

describe('a wheel event', () => {
  it('is a mouse notch when it is large or counted in lines or pages, and never when it is a trackpad’s pinch', () => {
    expect(isNotch(100, 0, false)).toBe(true);
    expect(isNotch(-120, 0, false)).toBe(true);
    expect(isNotch(3, 1, false)).toBe(true);
    expect(isNotch(1, 2, false)).toBe(true);
    expect(isNotch(12, 0, false)).toBe(false);
    expect(isNotch(100, 0, true)).toBe(false);
  });

  it('turns a trackpad’s scroll smoothly at the mock’s rate: about 150 pixels of small deltas are a first step', () => {
    let turned = 0;
    for (let event = 0; event < 10; event += 1) turned += wheelTurn(15.3, false);
    expect(turned).toBeCloseTo(FIRST_STOP, 2);
    expect(wheelTurn(-100, false)).toBeCloseTo(-0.22);
  });

  it('turns a trackpad’s pinch in its own smaller deltas, as the mock does', () => {
    expect(wheelTurn(28, true)).toBeCloseTo(FIRST_STOP, 1);
  });
});

describe('a turn in stops', () => {
  it('asks a pinch step for the first stop and a further span for each after it', () => {
    expect(turnForStop(0)).toBeCloseTo(Math.log(PINCH_STEP));
    expect(turnForStop(1)).toBeCloseTo(Math.log(STOP_SPAN));
    expect(turnForStop(5)).toBeCloseTo(NEXT_STOP);
  });

  it('moves nothing short of a step, one from a step, and one more for each span after it, either way', () => {
    expect(stopsOfTurn(FIRST_STOP * 0.99)).toBe(0);
    expect(stopsOfTurn(FIRST_STOP)).toBe(1);
    expect(stopsOfTurn(-FIRST_STOP)).toBe(1);
    expect(stopsOfTurn(FIRST_STOP + NEXT_STOP * 0.99)).toBe(1);
    expect(stopsOfTurn(FIRST_STOP + NEXT_STOP)).toBe(2);
    expect(stopsOfTurn(-(FIRST_STOP + 2 * NEXT_STOP))).toBe(3);
  });
});

describe('a pinch in stops', () => {
  it('moves one stop for an ordinary spread, as the mock settles a pinch of ×3.7 on the next stop', () => {
    expect(pinchStops(1.39)).toBe(0);
    expect(pinchStops(PINCH_STEP)).toBe(1);
    expect(pinchStops(2.25)).toBe(1);
    expect(pinchStops(3.67)).toBe(1);
  });

  it('crosses a further stop for each further span, spread or closed', () => {
    expect(pinchStops(PINCH_STEP * STOP_SPAN)).toBe(2);
    expect(pinchStops(10)).toBe(2);
    expect(pinchStops(1 / (PINCH_STEP * STOP_SPAN))).toBe(2);
    expect(pinchStops(PINCH_STEP * STOP_SPAN ** 2)).toBe(3);
  });

  it('moves nothing for a ratio that is not a spread', () => {
    expect(pinchStops(0)).toBe(0);
    expect(pinchStops(-2)).toBe(0);
    expect(pinchStops(Number.NaN)).toBe(0);
  });
});
