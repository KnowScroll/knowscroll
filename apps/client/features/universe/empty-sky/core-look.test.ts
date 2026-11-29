import { coreSeams, PLATES, seamOpacity, seamPath } from './core-look';

describe('the sleeping core', () => {
  it('has plates and seams, the same on every call and every device', () => {
    const seams = coreSeams();
    expect(PLATES).toBe(30);
    expect(seams.length).toBeGreaterThan(30);
    expect(coreSeams()).toBe(seams);
  });

  it('keeps every seam on the front of the sphere, inside the unit disc', () => {
    for (const seam of coreSeams()) {
      expect(seam.points.length).toBeGreaterThanOrEqual(2);
      for (const [x, y] of seam.points) expect(Math.hypot(x, y)).toBeLessThanOrEqual(1.001);
      expect(seam.light).toBeGreaterThanOrEqual(0);
      expect(seam.light).toBeLessThanOrEqual(1);
    }
  });

  it('is light enough to draw: about a thousand points, with most seams dim and some lit', () => {
    const seams = coreSeams();
    const points = seams.reduce((sum, seam) => sum + seam.points.length, 0);
    expect(points).toBeGreaterThan(500);
    expect(points).toBeLessThan(4000);
    expect(seams.filter((seam) => seam.light < 0.45).length).toBeGreaterThan(seams.length * 0.25);
    expect(seams.filter((seam) => seam.light >= 0.45).length).toBeGreaterThan(seams.length * 0.2);
  });

  it('writes the seams as one path per band of light, scaled to the radius, with y down', () => {
    const dim = seamPath(50, 0, 0.45);
    const lit = seamPath(50, 0.45, 1.01);
    expect(dim.startsWith('M')).toBe(true);
    expect(lit.startsWith('M')).toBe(true);
    const numbers = (dim + lit).match(/-?\d+\.\d/g)!.map(Number);
    for (const value of numbers) expect(Math.abs(value)).toBeLessThanOrEqual(50.1);
    // The two bands together are every seam: their segments add up.
    expect((dim.match(/M/g) ?? []).length + (lit.match(/M/g) ?? []).length).toBe(coreSeams().length);
  });

  it('leaves seams faint at rest and a little brighter where more light leaks', () => {
    expect(seamOpacity(0)).toBeGreaterThan(0);
    expect(seamOpacity(1)).toBeLessThanOrEqual(0.7);
    expect(seamOpacity(0.9)).toBeGreaterThan(seamOpacity(0.1));
  });
});
