import { Circle, ClipPath, Defs, G, Path, RadialGradient, Stop } from 'react-native-svg';
import type { SceneGeometry } from '@knowscroll/scene-core';
import { BODY_COLOURS, STAR_COLOUR } from './universe-palette';
import type { Vec } from './universe-layout';

/**
 * The small drawing kit of the formation story (U05): the new star and the new planet. Plain 2D
 * vector shapes computed from persisted descriptors; none of it encodes how much was watched or read.
 * The planet views (U03, U04) are drawn from the world generator instead (`planet/`).
 */
/** Closed path through the silhouette's vertices, scaled and turned about a centre. */
export function silhouettePath(geometry: SceneGeometry, centre: Vec, scale: number, turn = 0): string {
  const cos = Math.cos(turn),
    sin = Math.sin(turn);
  const points = geometry.silhouette.map((vertex) => {
    const x = vertex.x * scale,
      y = vertex.y * scale;
    return `${(centre.x + x * cos - y * sin).toFixed(2)},${(centre.y + x * sin + y * cos).toFixed(2)}`;
  });
  return `M ${points.join(' L ')} Z`;
}

const turnFromSeed = (seed: string) => (Number.parseInt(seed.slice(0, 4), 16) / 0xffff) * Math.PI * 2;

export interface PlanetGlyphProps {
  readonly cx: number;
  readonly cy: number;
  readonly r: number;
  readonly geometry: SceneGeometry;
  /** The seed of the descriptor; turns the land and sets the cloud lanes. */
  readonly seed: string;
}

/** A planet as ocean disc, land and rim, in the silhouette family the scene chose. */
export function PlanetGlyph({ cx, cy, r, geometry, seed }: PlanetGlyphProps) {
  const colours = BODY_COLOURS[geometry.palette];
  const id = `ks-planet-${geometry.objectId}`;
  const scale = (r * 0.8) / geometry.radius;
  const turn = turnFromSeed(seed);
  const centre = { x: cx, y: cy };
  return (
    <G>
      <Defs>
        <RadialGradient id={`${id}-ocean`} cx="34%" cy="28%" r="80%">
          <Stop offset="0" stopColor={colours.oceanLight} />
          <Stop offset="0.55" stopColor={colours.oceanMid} />
          <Stop offset="1" stopColor={colours.oceanDeep} />
        </RadialGradient>
        <RadialGradient id={`${id}-glow`} cx="50%" cy="50%" r="50%">
          <Stop offset="0.76" stopColor={colours.glow} stopOpacity={0.24} />
          <Stop offset="1" stopColor={colours.glow} stopOpacity={0} />
        </RadialGradient>
        <ClipPath id={`${id}-clip`}>
          <Circle cx={cx} cy={cy} r={r} />
        </ClipPath>
      </Defs>
      <Circle cx={cx} cy={cy} r={r * 1.3} fill={`url(#${id}-glow)`} />
      <Circle cx={cx} cy={cy} r={r} fill={`url(#${id}-ocean)`} />
      <G clipPath={`url(#${id}-clip)`}>
        <Path
          d={silhouettePath(geometry, centre, scale, turn)}
          fill={colours.land}
          stroke={colours.stroke}
          strokeWidth={1}
          strokeLinejoin="round"
        />
      </G>
      <Circle cx={cx} cy={cy} r={r + 0.5} fill="none" stroke="#B8FFF4" strokeOpacity={0.5} strokeWidth={1.5} />
    </G>
  );
}

/** The organising star: a warm core with two soft halos. */
export function StarGlyph({ cx, cy, r }: { cx: number; cy: number; r: number }) {
  return (
    <G>
      <Circle cx={cx} cy={cy} r={r * 2.7} fill={STAR_COLOUR} opacity={0.05} />
      <Circle cx={cx} cy={cy} r={r * 1.85} fill={STAR_COLOUR} opacity={0.1} />
      <Circle cx={cx} cy={cy} r={r} fill={STAR_COLOUR} />
    </G>
  );
}
