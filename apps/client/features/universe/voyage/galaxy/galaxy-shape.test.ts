import {
  CORE_POINTS,
  corePoints,
  GALAXY_POINTS,
  galaxyShape,
  nameHash,
  spiralPoints,
  STAR_RING,
  starSlot,
} from './galaxy-shape';

const degrees = (radians: number): number => (radians * 180) / Math.PI;

describe('the shape of a galaxy', () => {
  it('is the same for the same name, on every device', () => {
    expect(galaxyShape('Machine learning')).toEqual(galaxyShape('Machine learning'));
    expect(nameHash('Machine learning')).toBe(nameHash('Machine learning'));
  });

  it('has three to five arms, winds half to most of a turn, and is tipped 48 to 59 degrees', () => {
    for (const [index, name] of [
      'Space',
      'Earth',
      'Machine learning',
      'Computing',
      'History',
      'Human body',
    ].entries()) {
      const shape = galaxyShape(name, index);
      expect([3, 4, 5]).toContain(shape.arms);
      expect(shape.wind).toBeGreaterThanOrEqual(3.4);
      expect(shape.wind).toBeLessThanOrEqual(5.3);
      expect(degrees(shape.tilt)).toBeGreaterThanOrEqual(48);
      expect(degrees(shape.tilt)).toBeLessThanOrEqual(59);
    }
  });

  it('makes 3,600 points inside the rim, the same each time', () => {
    const shape = galaxyShape('Machine learning');
    const points = spiralPoints('Machine learning', shape);
    expect(points.sizes).toHaveLength(GALAXY_POINTS);
    expect(points.positions).toEqual(spiralPoints('Machine learning', shape).positions);
    for (let index = 0; index < GALAXY_POINTS; index += 1) {
      const rho = Math.hypot(points.positions[index * 3]!, points.positions[index * 3 + 2]!);
      expect(rho).toBeLessThanOrEqual(1);
      expect([0, 1, 2]).toContain(points.colours[index]);
    }
  });
});

describe('the galaxy’s crowded middle', () => {
  it('is 1,100 stars close round the hole, never on it, the same each time', () => {
    const core = corePoints('Machine learning');
    expect(core.sizes).toHaveLength(CORE_POINTS);
    expect(core.positions).toEqual(corePoints('Machine learning').positions);
    expect(core.positions).not.toEqual(corePoints('Space').positions);
    let inside = 0;
    for (let index = 0; index < CORE_POINTS; index += 1) {
      const reach = Math.hypot(
        core.positions[index * 3]!,
        core.positions[index * 3 + 1]!,
        core.positions[index * 3 + 2]!,
      );
      expect(reach).toBeGreaterThanOrEqual(0.0069);
      expect(reach).toBeLessThanOrEqual(0.0901);
      if (reach < 0.04) inside += 1;
      expect([0, 1, 2]).toContain(core.colours[index]);
    }
    expect(inside).toBeGreaterThan(CORE_POINTS * 0.6);
  });
});

describe('where a galaxy’s stars sit', () => {
  const shape = galaxyShape('Machine learning');

  it('puts every star a third to four fifths of the way out', () => {
    for (let ordinal = 0; ordinal < 24; ordinal += 1) {
      const slot = starSlot(ordinal, shape);
      const rho = Math.hypot(slot.x, slot.z);
      expect(rho).toBeGreaterThanOrEqual(STAR_RING.inner - 1e-9);
      expect(rho).toBeLessThanOrEqual(STAR_RING.outer + 1e-9);
    }
  });

  it('never moves a star placed before: a place depends on its ordinal alone', () => {
    const first = [0, 1, 2, 3].map((ordinal) => starSlot(ordinal, shape));
    const later = [0, 1, 2, 3, 4, 5].map((ordinal) => starSlot(ordinal, shape)).slice(0, 4);
    expect(later).toEqual(first);
  });

  it('gives no two of the first dozen stars the same place', () => {
    const slots = Array.from({ length: 12 }, (_, ordinal) => starSlot(ordinal, shape));
    for (let a = 0; a < slots.length; a += 1)
      for (let b = a + 1; b < slots.length; b += 1)
        expect(Math.hypot(slots[a]!.x - slots[b]!.x, slots[a]!.z - slots[b]!.z)).toBeGreaterThan(0.05);
  });
});
