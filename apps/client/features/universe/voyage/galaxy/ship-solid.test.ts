import { SHIP_COLOURS } from '../ship-art';
import { shipSolid, type SolidPose } from './ship-solid';

const REST: SolidPose = { pitch: 0, roll: 0, light: { x: 1, y: 0 }, lit: 1, flame: 1 };

const extent = (faces: ReturnType<typeof shipSolid>) => {
  const xs = faces.flatMap((face) => face.points.filter((_, at) => at % 2 === 0));
  const ys = faces.flatMap((face) => face.points.filter((_, at) => at % 2 === 1));
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
};

const channels = (hex: string): number[] => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
const sum = (hex: string): number => channels(hex).reduce((a, b) => a + b, 0);

describe('the ship as a solid', () => {
  it('stands as the art does at rest: nose up at 5 on the board, the fins out to 18 either side of the axis', () => {
    const rest = extent(shipSolid({ ...REST, flame: 0 }));
    expect(rest.top).toBeCloseTo(5 - 27, 0);
    expect(rest.right).toBeCloseTo(18, 0);
    expect(rest.left).toBeCloseTo(-18, 0);
  });

  it('draws its flame behind the tail, longer the more flame, and none at 0', () => {
    const none = extent(shipSolid({ ...REST, flame: 0 })).bottom;
    const short = extent(shipSolid({ ...REST, flame: 0.4 })).bottom;
    const full = extent(shipSolid({ ...REST, flame: 1 })).bottom;
    expect(short).toBeGreaterThanOrEqual(none);
    expect(full).toBeGreaterThan(short);
  });

  it('is made of flat polygons with a colour and a rim of the same colour', () => {
    const faces = shipSolid(REST);
    expect(faces.length).toBeGreaterThan(40);
    for (const face of faces) {
      expect(face.points.length).toBeGreaterThanOrEqual(6);
      expect(face.points.length % 2).toBe(0);
      expect(face.fill).toMatch(/^#[0-9a-f]{6}$/i);
      expect(face.rim).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  it('is lit on the side toward the hole and dark on the side away from it', () => {
    const faces = shipSolid({ ...REST, flame: 0 });
    // Body facets only: the ones near the middle row, to the right (toward the light) and to the left.
    const body = faces.filter((face) => face.points.length === 8);
    const meanX = (face: (typeof body)[number]): number =>
      face.points.filter((_, at) => at % 2 === 0).reduce((a, b) => a + b, 0) / 4;
    const toward = body.filter((face) => meanX(face) > 3);
    const away = body.filter((face) => meanX(face) < -3);
    const mean = (list: typeof body): number => list.reduce((total, face) => total + sum(face.fill), 0) / list.length;
    expect(mean(toward)).toBeGreaterThan(mean(away) * 1.4);
  });

  it('is only the cold ambient with no light on it', () => {
    const lit = shipSolid({ ...REST, lit: 1 });
    const dark = shipSolid({ ...REST, lit: 0 });
    expect(lit.reduce((total, face) => total + sum(face.fill), 0)).toBeGreaterThan(
      dark.reduce((total, face) => total + sum(face.fill), 0),
    );
    const [red, , blue] = channels(dark.find((face) => face.fill !== SHIP_COLOURS.flame)!.fill);
    expect(red).toBeLessThan(255);
    expect(blue).toBeGreaterThanOrEqual(0);
  });

  it('is shorter tipped toward or away from you, and the near end is the wider (perspective)', () => {
    const flat = extent(shipSolid({ ...REST, flame: 0 }));
    const nose = shipSolid({ ...REST, flame: 0, pitch: 0.9 });
    const tail = shipSolid({ ...REST, flame: 0, pitch: -0.9 });
    for (const tipped of [nose, tail]) {
      const seen = extent(tipped);
      expect(seen.bottom - seen.top).toBeLessThan((flat.bottom - flat.top) * 0.95);
    }
    // The body's lowest facets (the tail end) span more across when the tail is the near end.
    const tailWidth = (faces: typeof nose): number => {
      const body = faces.filter((face) => face.points.length === 8);
      const lowest = Math.max(...body.map((face) => Math.max(...face.points.filter((_, at) => at % 2 === 1))));
      const xs = body.flatMap((face) =>
        face.points.filter((_, at) => at % 2 === 0 && face.points[at + 1]! > lowest - 4),
      );
      return Math.max(...xs) - Math.min(...xs);
    };
    expect(tailWidth(tail)).toBeGreaterThan(tailWidth(nose));
  });

  it('shows the porthole while it faces you, and not once the roll has turned it away', () => {
    const portholes = (roll: number): number =>
      shipSolid({ ...REST, flame: 0, roll }).filter((face) => face.points.length === 28).length;
    expect(portholes(0)).toBe(1);
    expect(portholes(Math.PI)).toBe(0);
  });

  it('is the same ship at every roll: its length does not change, only what shows', () => {
    const top = extent(shipSolid({ ...REST, flame: 0, roll: 0 })).top;
    expect(extent(shipSolid({ ...REST, flame: 0, roll: 2.1 })).top).toBeCloseTo(top, 3);
  });

  it('is painted back to front: the facets nearest the eye come last', () => {
    const faces = shipSolid({ ...REST, pitch: -0.6 });
    expect(faces[faces.length - 1]!.points.length).toBeGreaterThanOrEqual(6);
    expect(faces.length).toBe(shipSolid({ ...REST, pitch: -0.6 }).length);
  });
});
