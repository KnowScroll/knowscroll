import {
  BODIES_FULL_TO,
  BODIES_GONE_AT,
  BODIES_NAMED_FROM,
  BODIES_NAMED_FULL,
  HERE_GLOW_STOPS,
  WEB_FROM,
  WEB_HALO_STOPS,
  WEB_WHOLE_AT,
  webLookAt,
} from './web-look';

describe('what is drawn at each distance of the camera', () => {
  it('is today’s universe stop at the universe stop: no web, the bodies whole', () => {
    expect(webLookAt(1, 4.6)).toEqual({ web: 0, bodies: 1 });
    expect(webLookAt(0.4, 4.6)).toEqual({ web: 0, bodies: 1 });
  });

  it('is the whole web and no bodies at the web stop, however near that stop is', () => {
    for (const webRatio of [2, 3, 4.6, 12]) expect(webLookAt(webRatio, webRatio)).toEqual({ web: 1, bodies: 0 });
  });

  it('thins the web as the camera comes in, and grows the bodies, each steadily', () => {
    let before = webLookAt(4.6, 4.6);
    for (let ratio = 4.5; ratio >= 1; ratio -= 0.05) {
      const now = webLookAt(ratio, 4.6);
      expect(now.web).toBeLessThanOrEqual(before.web + 1e-9);
      expect(now.bodies).toBeGreaterThanOrEqual(before.bodies - 1e-9);
      before = now;
    }
  });

  it('shows both between the stops, so the web comes up as the stars shrink into it', () => {
    const between = webLookAt(1.6, 4.6);
    expect(between.web).toBeGreaterThan(0);
    expect(between.web).toBeLessThan(1);
    expect(between.bodies).toBeGreaterThan(0);
    expect(between.bodies).toBeLessThan(1);
  });

  it('has its edges where the brief says: the web from 1.15, whole by 2.4; the bodies shrinking from 1.2, gone by 1.9', () => {
    expect([WEB_FROM, WEB_WHOLE_AT, BODIES_FULL_TO, BODIES_GONE_AT]).toEqual([1.15, 2.4, 1.2, 1.9]);
    expect(webLookAt(WEB_FROM, 6).web).toBe(0);
    expect(webLookAt(WEB_WHOLE_AT, 6).web).toBe(1);
    expect(webLookAt(BODIES_FULL_TO, 6).bodies).toBe(1);
    expect(webLookAt(BODIES_GONE_AT, 6).bodies).toBe(0);
  });

  it('names a body only once it is half drawn, and wholly once it is most of the way back', () => {
    expect(BODIES_NAMED_FROM).toBeGreaterThan(0);
    expect(BODIES_NAMED_FROM).toBeLessThan(BODIES_NAMED_FULL);
    expect(BODIES_NAMED_FULL).toBeLessThanOrEqual(1);
  });

  it('profiles a rim and a glow that end at 0 at their edge', () => {
    expect(WEB_HALO_STOPS[WEB_HALO_STOPS.length - 1]![1]).toBe(0);
    expect(HERE_GLOW_STOPS[HERE_GLOW_STOPS.length - 1]![1]).toBe(0);
  });
});
