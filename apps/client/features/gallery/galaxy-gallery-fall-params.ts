import type { FlightPlan } from '../universe/voyage/flight';
import { JET_SECONDS, stepSeconds, TIMED_STEPS, type FallStep } from '../universe/voyage/galaxy/fall-run';
import type { ShaderMode } from '../universe/voyage/galaxy/fall-shader';
import { first, type Raw } from './gallery-params';

/** The steps an address can start the fall at (`out` is the flight after the jet, which is not a step of the fall's own). */
export type FallStart = Exclude<FallStep, 'out'>;

/** What `/gallery-space?scene=galaxy` reads of the fall (#983), beside `readGalaxyParams`. */
export interface FallGalleryParams {
  /** The fall is on, from this step: it plays as the page opens (or, with `q`, is one still; with `film=1`, a film). */
  readonly start: FallStart;
  /** Stop after this step instead of going on to the next (a film of each step alone). */
  readonly only: boolean;
  /** The owner's question 2: the ship stretched and reddened in the pull. Off: it keeps its shape. */
  readonly stretch: boolean;
  /** The frame smeared toward the hole in the flight in and the dive. On. */
  readonly smear: boolean;
  /** `flat=1`: the flat picture in place of the shader; `flat=0`: never the flat picture; otherwise the page decides. */
  readonly shader: ShaderMode;
  /** The first look inside, radians (round, up): for a still. */
  readonly look: readonly [number, number] | null;
  /** Leaving through the jet to this star by name (`to=Training`); `to=galaxy` or none: out to the galaxy. */
  readonly to: string | null;
}

const STEPS: readonly FallStart[] = ['in', 'edge', 'pull', 'dive', 'plunge', 'inside', 'jet'];

const number = (value: string | undefined): number | null => {
  const read = Number(value);
  return value !== undefined && value !== '' && Number.isFinite(read) ? read : null;
};

/**
 * Reads `fall` (`in`, `edge`, `pull`, `dive`, `plunge`, `inside` or `jet`; `1` is `in`), `only=1`, `stretch=1`, `smear=0`,
 * `flat=1` or `flat=0`, `look=yaw,pitch` and `to` (a star's name, for `fall=jet`). Null when `fall` is absent or unknown.
 */
export function readFallParams(raw: Raw): FallGalleryParams | null {
  const named = first(raw['fall']);
  const start = named === '1' || named === 'all' ? 'in' : STEPS.find((step) => step === named);
  if (start === undefined) return null;
  const [yaw, pitch] = (first(raw['look']) ?? '').split(',').map((part) => number(part));
  const flat = first(raw['flat']);
  const to = first(raw['to']);
  return {
    start,
    only: first(raw['only']) === '1',
    stretch: first(raw['stretch']) === '1',
    smear: first(raw['smear']) !== '0',
    shader: flat === '1' ? 'flat' : flat === '0' ? 'shader' : 'auto',
    look: yaw === undefined || yaw === null || pitch === undefined || pitch === null ? null : [yaw, pitch],
    to: to === undefined || to === '' || to === 'galaxy' ? null : to,
  };
}

/** How long a film of the fall runs, seconds: the steps from `start` (or only that one), then a few seconds inside. */
export function fallFilmSeconds(start: FallStart, only: boolean, plan: FlightPlan | null): number {
  if (start === 'jet') return JET_SECONDS + 4.5;
  if (start === 'inside') return only ? 6 : 8;
  const steps = only ? [start] : TIMED_STEPS.slice(TIMED_STEPS.indexOf(start));
  const seconds = steps.reduce((sum, step) => sum + stepSeconds({ plan }, step), 0);
  return seconds + (only ? 0.4 : 5);
}
