import { lerp } from '../../space/paint';
import { galaxyDistances, SCALE_A } from './galaxy-stops';
import { galaxyLook, lightNameShare, neighboursShare, NEIGHBOUR_DIM, planetNameShare, thrustStep } from './galaxy-look';

const distances = galaxyDistances(SCALE_A, { width: 390, height: 844 });
const lookAt = (distance: number, galaxyPx: number, holePx = 6.5) =>
  galaxyLook({ distance, galaxyPx, holePx, distances });

describe('the stars round a galaxy', () => {
  it('keep the share the look gives them, from the galaxy stop (dim) out to the cluster stop (whole)', () => {
    expect(neighboursShare(distances.cluster, distances)).toBeCloseTo(1, 9);
    expect(neighboursShare(distances.galaxy, distances)).toBeCloseTo(NEIGHBOUR_DIM, 9);
    expect(neighboursShare(distances.galaxy / 10, distances)).toBeCloseTo(NEIGHBOUR_DIM, 9);
    const middle = neighboursShare(Math.sqrt(distances.galaxy * distances.cluster), distances);
    expect(middle).toBeGreaterThan(NEIGHBOUR_DIM);
    expect(middle).toBeLessThan(1);
    expect(neighboursShare(distances.galaxy * 1.5, distances)).toBe(lookAt(distances.galaxy * 1.5, 50).neighbours);
  });
});

describe('what of a galaxy shows at each distance', () => {
  it('steps the cluster’s other stars back at the galaxy, and has them whole at the cluster', () => {
    expect(lookAt(distances.cluster, 50).neighbours).toBeCloseTo(1, 6);
    expect(lookAt(distances.galaxy, 170).neighbours).toBeCloseTo(NEIGHBOUR_DIM, 6);
    expect(lookAt(distances.star, 2000).neighbours).toBeCloseTo(NEIGHBOUR_DIM, 6);
  });

  it('changes every share smoothly along a flight from the cluster to a star: no step bigger than a small one', () => {
    // The galaxy is 170 points across in radius at its stop, and its hole 0.006 of that, never under 6.5.
    const along = (share: number) => {
      const distance = Math.exp(lerp(Math.log(distances.cluster), Math.log(distances.star), share));
      const galaxyPx = (170 * distances.galaxy) / distance;
      return lookAt(distance, galaxyPx, Math.max(6.5, galaxyPx * 0.006));
    };
    const steps = 400;
    let previous = along(0);
    for (let index = 1; index <= steps; index += 1) {
      const now = along(index / steps);
      for (const key of Object.keys(now) as (keyof typeof now)[])
        expect(Math.abs(now[key] - previous[key])).toBeLessThan(0.08);
      previous = now;
    }
  });

  it('shows the hole and the names of the galaxy’s stars at the galaxy stop, and not from the cluster', () => {
    const galaxy = lookAt(distances.galaxy, 170);
    expect(galaxy.hole).toBe(1);
    expect(galaxy.starNames).toBe(1);
    expect(galaxy.heartName).toBeCloseTo(0.9, 6);
    const cluster = lookAt(distances.cluster, 40);
    expect(cluster.hole).toBe(0);
    expect(cluster.galaxyName).toBeGreaterThan(0);
  });

  it('takes the black hole’s name away as the hole grows, so it never sits on a big disc', () => {
    expect(lookAt(distances.heart, 10000, 62).heartName).toBe(0);
  });
});

describe('names fade with what they name', () => {
  it('writes a star of the galaxy while it is a light, and not once its sun is grown', () => {
    expect(lightNameShare(3)).toBe(1);
    expect(lightNameShare(14)).toBe(0);
    expect(lightNameShare(10.5)).toBeGreaterThan(0);
    expect(lightNameShare(10.5)).toBeLessThan(1);
  });

  it('writes a planet once it is 13 points across', () => {
    expect(planetNameShare(3)).toBe(0);
    expect(planetNameShare(7)).toBe(1);
  });
});

describe('the thrust of a flight', () => {
  it('rises toward half the rate the log of the distance changes, at most 1, and settles to 0 at rest', () => {
    let thrust = 0;
    for (let frame = 0; frame < 60; frame += 1) thrust = thrustStep(thrust, 3, 1 / 30, true, false);
    expect(thrust).toBeGreaterThan(0.99);
    for (let frame = 0; frame < 60; frame += 1) thrust = thrustStep(thrust, 0, 1 / 30, false, false);
    expect(thrust).toBeLessThan(0.01);
  });

  it('is never there under reduced motion', () => {
    expect(thrustStep(0.5, 4, 1 / 30, true, true)).toBe(0);
  });
});
