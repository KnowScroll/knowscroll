import type { GalaxyStop } from '../universe/voyage/galaxy/galaxy-stops';
import { first, type Raw } from './gallery-params';

/** What `/gallery-space?scene=galaxy` reads from its address. */
export interface GalaxyGalleryParams {
  /** The stop the page opens at. */
  readonly stop: GalaxyStop;
  /** At the `star` stop, which star (by name, else the first). */
  readonly star: string | null;
  /** `a`, the proposed scale, or `b`, the prototype's ratio (for comparison only). */
  readonly scale: 'a' | 'b';
  /** A fixed scene time for a still frame, seconds; null plays in real time. */
  readonly t: number | null;
  /** How far the galaxy is turned by hand, radians. */
  readonly turn: number;
  /** The black hole's card starts open. */
  readonly card: boolean;
  /** 3D off: the plain list, as when WebGL is missing. */
  readonly gl: boolean;
  /** The frame numbers are written at the bottom left. */
  readonly readout: boolean;
  /**
   * A still of a flight: where it left from (`from=galaxy`, `from=star:Training`) and how far through it is (`q`, 0 to
   * 1). It flies to `stop` (and `star`). Null without both.
   */
  readonly flight: { readonly from: GalaxyStop; readonly star: string | null; readonly q: number } | null;
}

const STOPS: readonly GalaxyStop[] = ['cluster', 'galaxy', 'heart', 'star'];

const number = (value: string | undefined): number | null => {
  const read = Number(value);
  return value !== undefined && value !== '' && Number.isFinite(read) ? read : null;
};

/**
 * Reads `stop` (`cluster`, `galaxy`, `heart`, `star`; default `galaxy`), `star` (a star's name), `scale` (`a` or `b`;
 * default `a`), `t` (seconds: a still at that time), `turn` (radians), `card=1`, `gl=0`, `readout=1`, and `from` with
 * `q` for a still part way through a flight. Anything else falls back to the default.
 */
export function readGalaxyParams(raw: Raw): GalaxyGalleryParams {
  const stop = first(raw['stop']);
  const star = first(raw['star']);
  const [fromStop, fromStar] = (first(raw['from']) ?? '').split(':');
  const from = STOPS.find((known) => known === fromStop);
  const q = number(first(raw['q']));
  return {
    stop: STOPS.find((known) => known === stop) ?? 'galaxy',
    star: star === undefined || star === '' ? null : star,
    scale: first(raw['scale']) === 'b' ? 'b' : 'a',
    t: number(first(raw['t'])),
    turn: number(first(raw['turn'])) ?? 0,
    card: first(raw['card']) === '1',
    gl: first(raw['gl']) !== '0',
    readout: first(raw['readout']) === '1',
    flight:
      from === undefined || q === null
        ? null
        : { from, star: fromStar === undefined || fromStar === '' ? null : fromStar, q: Math.min(1, Math.max(0, q)) },
  };
}
