import { planFlight } from '../universe/voyage/flight';
import { fallFilmSeconds, readFallParams } from './galaxy-gallery-fall-params';

describe('what the galaxy gallery reads of the fall', () => {
  it('has no fall unless `fall` names a step', () => {
    expect(readFallParams({})).toBeNull();
    expect(readFallParams({ fall: 'sideways' })).toBeNull();
  });

  it('reads each step, and 1 or all as the whole fall from the flight in', () => {
    for (const step of ['in', 'edge', 'pull', 'dive', 'plunge', 'inside', 'jet'] as const)
      expect(readFallParams({ fall: step })?.start).toBe(step);
    expect(readFallParams({ fall: '1' })?.start).toBe('in');
    expect(readFallParams({ fall: 'all' })?.start).toBe('in');
  });

  it("keeps the ship's shape, smears the frame and lets the page choose the shader, by default", () => {
    expect(readFallParams({ fall: 'pull' })).toEqual({
      start: 'pull',
      only: false,
      stretch: false,
      smear: true,
      shader: 'auto',
      look: null,
      to: null,
    });
  });

  it('reads every choice', () => {
    expect(
      readFallParams({
        fall: 'jet',
        only: '1',
        stretch: '1',
        smear: '0',
        flat: '1',
        look: '0.5,-0.25',
        to: 'Training',
      }),
    ).toEqual({
      start: 'jet',
      only: true,
      stretch: true,
      smear: false,
      shader: 'flat',
      look: [0.5, -0.25],
      to: 'Training',
    });
    expect(readFallParams({ fall: 'plunge', flat: '0' })?.shader).toBe('shader');
  });

  it('ignores a look that is not two numbers, and `to=galaxy` is the default way out', () => {
    expect(readFallParams({ fall: 'inside', look: '0.5' })?.look).toBeNull();
    expect(readFallParams({ fall: 'inside', look: 'a,b' })?.look).toBeNull();
    expect(readFallParams({ fall: 'jet', to: 'galaxy' })?.to).toBeNull();
  });

  it('knows how long a film of each is', () => {
    const plan = {
      ...planFlight({
        fromDistance: 10,
        toDistance: 1,
        peakDistance: null,
        launchFocus: [0, 0, 0],
        fromChain: [{ distance: 10, point: [0, 0, 0] }],
        toChain: [{ distance: 1, point: [0, 0, 0] }],
        touchesGround: false,
      }),
      seconds: 4,
    };
    // The whole fall: 4 + 2 + 1.8 + 1 + 1.7, and five seconds inside.
    expect(fallFilmSeconds('in', false, plan)).toBeCloseTo(10.5 + 5);
    // From the edge, the flight in is not part of it.
    expect(fallFilmSeconds('edge', false, null)).toBeCloseTo(6.5 + 5);
    expect(fallFilmSeconds('pull', true, null)).toBeCloseTo(1.8 + 0.4);
    expect(fallFilmSeconds('jet', false, null)).toBeCloseTo(6);
  });
});
