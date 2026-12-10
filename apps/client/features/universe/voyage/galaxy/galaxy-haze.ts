/**
 * A galaxy's glow, painted once into plain pixels (the prototype's `discSprite` haze, map section 2.2): a faint violet
 * disc, a soft blob of violet or magenta at four places along each arm, and a bright cream-orange heart. Every galaxy is
 * violet and magenta with that heart, whatever its star's colour family. Pure: no canvas, so it is the same on the web,
 * on Hermes and in a test.
 *
 * The picture lies on the galaxy's disc: column `x` and row `z` of the unit disc (row 0 at `z = +1`, as a plane turned
 * to lie flat reads it), the disc's rim at `1 / 1.15` of the half side.
 */
import { TAU } from '../../space/paint';
import type { PixelImage } from '../../space/texture-data';
import type { GalaxyShape } from './galaxy-shape';

/** The prototype's sprite size, pixels. */
export const HAZE_SIZE = 384;
/** The picture's half side, in galaxy radii (`u = size / 2 / 1.15`). */
export const HAZE_REACH = 1.15;

type Stop = readonly [at: number, red: number, green: number, blue: number, alpha: number];

interface Blob {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly stops: readonly Stop[];
}

const MAGENTA = [225, 75, 234] as const;
const VIOLET = [155, 77, 255] as const;

function stopAt(stops: readonly Stop[], at: number): readonly [number, number, number, number] {
  for (let index = 1; index < stops.length; index += 1) {
    const far = stops[index]!;
    if (at > far[0]) continue;
    const near = stops[index - 1]!;
    const k = (at - near[0]) / (far[0] - near[0]);
    return [
      near[1] + (far[1] - near[1]) * k,
      near[2] + (far[2] - near[2]) * k,
      near[3] + (far[3] - near[3]) * k,
      near[4] + (far[4] - near[4]) * k,
    ];
  }
  const last = stops[stops.length - 1]!;
  return [last[1], last[2], last[3], last[4]];
}

/** The blobs of a galaxy's glow, on the unit disc, back to front. */
function blobsOf(shape: Pick<GalaxyShape, 'arms' | 'wind'>): Blob[] {
  const blobs: Blob[] = [
    {
      x: 0,
      z: 0,
      radius: 1.08,
      stops: [
        [0, 190, 150, 255, 0.2],
        [0.6, 160, 110, 255, 0.1],
        [1, 150, 100, 255, 0],
      ],
    },
  ];
  for (let arm = 0; arm < shape.arms; arm += 1)
    for (const rho of [0.24, 0.42, 0.6, 0.78]) {
      const angle = (arm * TAU) / shape.arms + rho * shape.wind;
      const [red, green, blue] = (arm + Math.round(rho * 10)) % 2 === 1 ? MAGENTA : VIOLET;
      blobs.push({
        x: rho * Math.cos(angle),
        z: rho * Math.sin(angle),
        radius: 0.3 - rho * 0.12,
        stops: [
          [0, red, green, blue, 0.34],
          [0.5, red, green, blue, 0.16],
          [1, red, green, blue, 0],
        ],
      });
    }
  blobs.push({
    x: 0,
    z: 0,
    radius: 0.36,
    stops: [
      [0, 255, 250, 235, 0.96],
      [0.22, 255, 220, 160, 0.7],
      [0.55, 255, 160, 100, 0.24],
      [1, 255, 130, 90, 0],
    ],
  });
  return blobs;
}

/**
 * The glow of a galaxy of `shape`, premultiplied: each pixel's colour is the light it adds, its alpha how much it covers
 * (the blobs laid one over another, as the prototype paints them).
 */
export function galaxyHaze(shape: Pick<GalaxyShape, 'arms' | 'wind'>, size = HAZE_SIZE): PixelImage {
  const data = new Uint8Array(size * size * 4);
  const blobs = blobsOf(shape);
  const half = size / 2;
  for (let row = 0; row < size; row += 1)
    for (let column = 0; column < size; column += 1) {
      const x = ((column + 0.5 - half) / half) * HAZE_REACH;
      const z = -((row + 0.5 - half) / half) * HAZE_REACH;
      let red = 0;
      let green = 0;
      let blue = 0;
      let cover = 0;
      for (const blob of blobs) {
        const at = Math.hypot(x - blob.x, z - blob.z) / blob.radius;
        if (at >= 1) continue;
        const [r, g, b, a] = stopAt(blob.stops, at);
        // One layer over the ones under it ("source over"), premultiplied.
        red = r * a + red * (1 - a);
        green = g * a + green * (1 - a);
        blue = b * a + blue * (1 - a);
        cover = a + cover * (1 - a);
      }
      const offset = (row * size + column) * 4;
      data[offset] = Math.round(red);
      data[offset + 1] = Math.round(green);
      data[offset + 2] = Math.round(blue);
      data[offset + 3] = Math.round(cover * 255);
    }
  return { data, width: size, height: size };
}
