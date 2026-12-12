/**
 * The plunge past the horizon and the jet out, as the numbers the crossing's fragment shader is given (#983; the
 * prototype's `FX.draw` calls in `drawInside`, map sections 3.4 and 3.5). The shader is the crossing's own
 * (`crossing/crossing-shader.ts`: a throat of lit gas, drawn at a pixel ratio of at most 1.25), so nothing new is loaded:
 * the plunge is the throat reddening to violet with the last light of outside closing to a point ahead, and the jet is
 * the same throat run backward in white and blue.
 *
 * When the shader cannot be drawn (WebGL lost, or the frames too slow) the prototype's flat picture stands in: a dark
 * fill with a ring of light closing, and for the jet the white glow alone. Pure: the choice is `flatWanted`.
 */
import { clamp } from '../../space/paint';
import type { CrossingFrame, CrossingShaderUniforms } from '../../crossing/crossing-frame';
import { PLUNGE_SECONDS } from './fall-run';

/** Where the throat is on the screen, as a share of the height from the top: the prototype's 0.46 on a phone, 0.5 on a desktop. */
export const throatHeight = (desktop: boolean): number => (desktop ? 0.5 : 0.46);

const SEED = 3;

interface ScreenSize {
  readonly width: number;
  readonly height: number;
}

/** The throat's centre as the shader reads it: from the middle of the screen, in short sides, y up. */
function centreOf(size: ScreenSize, desktop: boolean): readonly [number, number] {
  const shortSide = Math.min(size.width, size.height);
  return [0, (size.height / 2 - size.height * throatHeight(desktop)) / shortSide];
}

/**
 * The plunge, `insideSeconds` from -1.7 (it begins) to 0 (you are through): gas streams in round you, reddening to
 * violet, the last light of outside ahead closes to a point, and the dark grows until it is all there is.
 */
export function plungeShader(insideSeconds: number, size: ScreenSize, desktop: boolean): CrossingShaderUniforms {
  const p = clamp(1 + insideSeconds / PLUNGE_SECONDS);
  return {
    time: 20 + (insideSeconds + PLUNGE_SECONDS) * (1 + p),
    centre: centreOf(size, desktop),
    ballRadius: 0,
    open: 1,
    tint: p,
    twist: 5 + 5 * p,
    speed: 0.9,
    farRadius: 0.16 + 2.2 * Math.pow(p, 2.4),
    dark: 1,
    glow: 0,
    seed: SEED,
    colours: { a: '#FFE0AE', m: '#FF5A2A', b: '#6A3CFF' },
  };
}

/** The jet out, `q` of the way through it (`seconds` in): the throat run backward, white and blue, and the light at its end growing. */
export function jetShader(q: number, seconds: number, size: ScreenSize, desktop: boolean): CrossingShaderUniforms {
  return {
    time: 40 + seconds * 1.2,
    centre: centreOf(size, desktop),
    ballRadius: 0,
    open: 1,
    tint: q,
    twist: -2,
    speed: -1.5,
    farRadius: 0,
    dark: 0,
    glow: 0.15 + 1.5 * q * q,
    seed: SEED,
    colours: { a: '#8FC4FF', m: '#D8ECFF', b: '#FFFFFF' },
  };
}

/** How much of the jet's picture shows over what is under it: it comes up over the first 0.4 of the jet. */
export const jetOpacity = (q: number): number => Math.min(1, 2.4 * q);

/** The jet's white glow, drawn over the shader (and alone when there is none): its radius in points and its alpha at the middle. */
export function jetGlow(q: number): { readonly radius: number; readonly alpha: number; readonly halo: number } {
  return { radius: 30 + 520 * q * q, alpha: 0.5 + 0.5 * q, halo: 0.5 * q };
}

/** The flat stand-in for the plunge: the ring of light closing, its radius as a share of 0.6 of the screen's diagonal, and its alpha. */
export function flatPlunge(insideSeconds: number): { readonly ringShare: number; readonly ringAlpha: number } {
  const p = clamp(1 + insideSeconds / PLUNGE_SECONDS);
  return { ringShare: 1 - p, ringAlpha: 0.4 * (1 - p) };
}

/**
 * The shader's frame in the crossing's own stage: the crossing's marks, shake and flash left empty, so the stage draws
 * the shader and nothing else.
 */
export function shaderOnly(shader: CrossingShaderUniforms): CrossingFrame {
  return {
    q: 0,
    seconds: shader.time,
    shader,
    shake: { x: 0, y: 0 },
    behind: null,
    ahead: null,
    ring: null,
    labels: [],
    names: [],
    flash: 0,
  };
}

/** The gaps between the last frames drawn, milliseconds, newest last. */
const PACE_WINDOW = 12;
/** Under about 12 frames a second the throat would stutter: the flat picture is kinder. */
const TOO_SLOW_MS = 80;
const PACE_NEEDED = 6;

/** Adds the gap since the last frame to the recent ones. */
export const withGap = (recent: readonly number[], gapMs: number): number[] => [...recent, gapMs].slice(-PACE_WINDOW);

/** Whether the recent frames are too slow for the shader (the middle gap, not the worst, so one stall is not enough). */
export function tooSlow(recent: readonly number[]): boolean {
  if (recent.length < PACE_NEEDED) return false;
  const sorted = [...recent].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)]! > TOO_SLOW_MS;
}

/** How the owner asked for the shader: `auto` (the default), `flat` (always the flat picture) or `shader` (never the flat one). */
export type ShaderMode = 'auto' | 'flat' | 'shader';

/** Whether the flat stand-in is drawn: asked for, or WebGL was lost, or (in `auto`) the frames have been too slow. */
export function flatWanted(mode: ShaderMode, lost: boolean, slow: boolean): boolean {
  if (mode === 'flat') return true;
  if (mode === 'shader') return lost;
  return lost || slow;
}
