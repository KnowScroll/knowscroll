import type { GalaxyStop } from '../universe/voyage/galaxy/galaxy-stops';
import { first, type Raw } from './gallery-params';

/** A stop named in the address: the stop, and the star and planet by name where it needs them. */
export interface NamedStop {
  readonly stop: GalaxyStop;
  readonly star: string | null;
  readonly planet: string | null;
}

/** What `/gallery-space?scene=galaxy` reads from its address. */
export interface GalaxyGalleryParams {
  /** Where the page opens (`stop`, `star`, `planet`). */
  readonly at: NamedStop;
  /** `a`, the scale the owner kept, or `b`, the prototype's ratio (for comparison only). */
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
  /** A flight to `at` from here (`from=galaxy`, `from=star:Training`, `from=planet:Attention:Self-attention`). */
  readonly from: NamedStop | null;
  /** A still part way through that flight, 0 to 1. */
  readonly q: number | null;
  /** Film mode, for clips: nothing plays by itself; the page is stepped through time from the browser (`window.__galaxyFilm`). */
  readonly film: boolean;
  /** The place flown to was flown to before (the prototype's `seen`): the flight takes 0.55 of the time. */
  readonly again: boolean;
}

const STOPS: readonly GalaxyStop[] = ['cluster', 'galaxy', 'heart', 'star', 'planet', 'ground'];

const number = (value: string | undefined): number | null => {
  const read = Number(value);
  return value !== undefined && value !== '' && Number.isFinite(read) ? read : null;
};
const named = (value: string | undefined): string | null => (value === undefined || value === '' ? null : value);

/** `stop:star:planet`, as `from` names a place. */
function stopNamed(text: string | undefined): NamedStop | null {
  const [stop, star, planet] = (text ?? '').split(':');
  const known = STOPS.find((each) => each === stop);
  return known === undefined ? null : { stop: known, star: named(star), planet: named(planet) };
}

/**
 * Reads `stop` (`cluster`, `galaxy`, `heart` or `hole`, `star`, `planet`, `ground`; default `galaxy`), `star` and `planet` (names),
 * `scale` (`a` or `b`; default `a`), `t` (seconds: a still at that time), `turn` (radians), `card=1`, `gl=0`,
 * `readout=1`, `from` (a place it flies from: with `q` a still part way through, with `film=1` a film, and alone a flight
 * as the page opens) and `again=1` (that place was flown to before). Anything else falls back to the default.
 */
export function readGalaxyParams(raw: Raw): GalaxyGalleryParams {
  const stop = first(raw['stop']) === 'hole' ? 'heart' : first(raw['stop']);
  const q = number(first(raw['q']));
  return {
    at: {
      stop: STOPS.find((known) => known === stop) ?? 'galaxy',
      star: named(first(raw['star'])),
      planet: named(first(raw['planet'])),
    },
    scale: first(raw['scale']) === 'b' ? 'b' : 'a',
    t: number(first(raw['t'])),
    turn: number(first(raw['turn'])) ?? 0,
    card: first(raw['card']) === '1',
    gl: first(raw['gl']) !== '0',
    readout: first(raw['readout']) === '1',
    from: stopNamed(first(raw['from'])),
    q: q === null ? null : Math.min(1, Math.max(0, q)),
    film: first(raw['film']) === '1',
    again: first(raw['again']) === '1',
  };
}
