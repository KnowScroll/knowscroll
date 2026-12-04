/**
 * The mock's play in your own Universe (Wave 4, `Universe.dc.html` tour C), for the stage's controller: at a star, a
 * finger on the sun drags it and its planets trail on springs, and a finger on a planet pulls it on a rubber band that
 * snaps back; on empty sky, a finger held still for a moment and then moved stirs the dust motes. The keys do the same
 * on a desktop: I J K L move the sun, P pulls a planet, T stirs the dust.
 *
 * What must stay true: it is play. Nothing is stored, sent or moved for good: the offsets live here only while
 * something is held or settling, and the driver draws them (`star-play-scene.ts`, `motes-layer.ts`). Under reduced
 * motion there are no springs and no stirring: each input draws one still frame, and a let-go body is home at once.
 */
import type { SpaceAnchor } from '../../space/space-surface';
import type { BirthHolder } from '../birth/birth-holder';
import type { GlobeOnScreen, VoyageControl } from '../voyage-control';
import type { Stop } from '../ladder';
import {
  createStarPlay,
  grabPlanet,
  grabSun,
  holding,
  letGoPlanet,
  letGoSun,
  moveSun,
  pullPlanet,
  starPlayAtRest,
  starPlayOffsets,
  stepStarPlay,
  type StarPlay,
} from './star-springs';

interface Point {
  readonly x: number;
  readonly y: number;
}

/** What a finger took: the sun of the star in view, one of its planets, or the dust. */
export type Grab =
  { readonly kind: 'sun' } | { readonly kind: 'planet'; readonly id: string } | { readonly kind: 'stir' };

/** A finger has to rest this long (ms) on empty sky before moving for the move to stir the dust (the prototype's 280). */
export const STIR_HOLD_MS = 280;
/** The stops where dust motes float, and so where a held finger stirs them. */
const DUST_STOPS: readonly Stop[] = ['universe', 'cluster', 'star'];
/**
 * A finger this near a planet (points beyond its disc) takes it, the prototype's `R + 8`; at least half its button's 48
 * points, so a press on the planet's button takes the planet it names.
 */
const PLANET_REACH = 8;
const PLANET_REACH_LEAST = 24;
/** A finger within this share of the sun's radius (at least {@link SUN_REACH_LEAST} points) takes it. */
const SUN_REACH = 1.1;
const SUN_REACH_LEAST = 24;
/** A press this near a named place is on its button, never on empty sky: it does not stir. */
const PLACE_CLEAR = 24;
/** One press of I J K L moves the sun this far (points), as a ship key moves the ship. */
const SUN_KEY_STEP = 22;
/** The keys let go of the sun (or a pulled planet) this long after the last press (ms). */
const KEY_LET_GO_MS = 700;
/** P pulls the planet this far out from its sun (points), then lets it go. */
const PLANET_KEY_PULL = 70;
/** T stirs round the middle of the screen: a finger going round this circle (points) for this long (seconds). */
const STIR_KEY_RADIUS = 70;
const STIR_KEY_SECONDS = 1.2;
const STIR_KEY_TURNS = 1.5;

const SUN_KEYS: Readonly<Record<string, readonly [number, number]>> = {
  i: [0, -1],
  j: [-1, 0],
  k: [0, 1],
  l: [1, 0],
};

/** What the play reads of the stage, fresh each time. */
export interface PlayInputs {
  /** Play is offered: your own Universe in the new look. False (a friend's Universe, the gallery's), there is none. */
  readonly play: boolean;
  readonly stop: Stop;
  /** The star in view at a star stop; null anywhere else. */
  readonly systemId: string | null;
  readonly size: { readonly width: number; readonly height: number };
  readonly reducedMotion: boolean;
  /** A star's planets, innermost first: the outer ones trail further. */
  readonly planetsOf: (systemId: string) => readonly string[];
  readonly birth: BirthHolder | null;
}

export interface PlayController {
  /** What a single finger that came down at `at`, and rested there `restedMs` before moving, takes; null: nothing. */
  grab(at: Point, restedMs: number): Grab | null;
  /** The finger took `grab`. */
  begin(grab: Grab): void;
  /** The finger moved by (`dx`, `dy`) since its last move, and is at `at` now. */
  move(dx: number, dy: number, at: Point): void;
  /** The finger lifted (or the touch was taken away). */
  letGo(): void;
  /** A frame of `dt` seconds was drawn, the ship was hidden by a flight if `flying`, and the sun of the star was at `sun`. */
  frame(dt: number, flying: boolean, sun: GlobeOnScreen | null): void;
  /** A key on the focused stage: whether it was one of the play's. */
  key(name: string): boolean;
  /** The place in view changed: what was held is let go and everything is drawn where it was built. */
  placeChanged(): void;
  /** Stops the timers the keys started. */
  dispose(): void;
}

/**
 * The play of one stage. It writes `control.starPlay` and `control.motes`, and calls `redrawStill` when, under reduced
 * motion, an input changed the picture with no frame to show it.
 */
export function createPlayController(
  control: Pick<VoyageControl, 'starPlay' | 'motes'>,
  read: () => PlayInputs,
  anchors: () => readonly SpaceAnchor[],
  redrawStill: () => void,
  tell: (line: string) => void,
): PlayController {
  let play: StarPlay | null = null;
  let grabbed: Grab | null = null;
  let stir: Point | null = null;
  /** What `control.motes` holds where play is offered: one object, its finger changed in place, so a frame makes none. */
  const motes: { stir: Point | null } = { stir: null };
  let sun: GlobeOnScreen | null = null;
  let flying = false;
  let keyTimer: ReturnType<typeof setTimeout> | undefined;
  /** T's finger going round: seconds left, and how far round it is. */
  let keyStir: { left: number; turn: number } | null = null;

  const publish = (now: PlayInputs = read()) => {
    control.starPlay = play === null ? null : { systemId: play.systemId, ...starPlayOffsets(play) };
    motes.stir = stir;
    control.motes = now.play ? motes : null;
  };
  /** Under reduced motion there is no frame loop: settle the springs at once and draw the still frame again. */
  const settleStill = () => {
    const now = read();
    if (!now.reducedMotion) return publish();
    if (play !== null) {
      play = stepStarPlay(play, 0, true);
      if (holding(play) === null && starPlayAtRest(play)) play = null;
    }
    publish();
    redrawStill();
  };
  const playAt = (systemId: string): StarPlay =>
    play !== null && play.systemId === systemId ? play : createStarPlay(systemId, read().planetsOf(systemId));

  /** The planets of the star in view that a finger may take: drawn, named, and not held back for a birth. */
  const planets = (now: PlayInputs) =>
    anchors().filter(
      (anchor) =>
        anchor.kind === 'planet' &&
        anchor.visible &&
        anchor.systemId === now.systemId &&
        now.birth?.unnamed(anchor.id) !== true,
    );
  const nearestPlanet = (now: PlayInputs, at: Point): SpaceAnchor | null => {
    let best: SpaceAnchor | null = null;
    let bestDistance = Infinity;
    for (const anchor of planets(now)) {
      const distance = Math.hypot(anchor.x - at.x, anchor.y - at.y);
      if (distance <= Math.max(PLANET_REACH_LEAST, anchor.radiusPx + PLANET_REACH) && distance < bestDistance) {
        best = anchor;
        bestDistance = distance;
      }
    }
    return best;
  };
  const onEmptySky = (at: Point) =>
    anchors().every(
      (anchor) =>
        !anchor.visible || Math.hypot(anchor.x - at.x, anchor.y - at.y) > Math.max(PLACE_CLEAR, anchor.radiusPx),
    );
  const clearKeys = () => {
    clearTimeout(keyTimer);
    keyTimer = undefined;
  };
  /** Lets go of what the keys hold (the sun, or a planet P pulled), as their pause does. */
  const releaseKeyHold = () => {
    clearKeys();
    if (play === null) return;
    play = holding(play) === 'sun' ? letGoSun(play) : letGoPlanet(play);
    settleStill();
  };
  const letGoLater = () => {
    clearTimeout(keyTimer);
    keyTimer = setTimeout(releaseKeyHold, KEY_LET_GO_MS);
  };

  return {
    grab(at, restedMs) {
      const now = read();
      if (!now.play || flying) return null;
      if (now.stop === 'star' && now.systemId !== null) {
        const planet = nearestPlanet(now, at);
        if (planet !== null) return { kind: 'planet', id: planet.id };
        if (
          sun !== null &&
          Math.hypot(sun.x - at.x, sun.y - at.y) <= Math.max(SUN_REACH_LEAST, sun.radiusPx * SUN_REACH)
        )
          return { kind: 'sun' };
      }
      if (!now.reducedMotion && restedMs >= STIR_HOLD_MS && DUST_STOPS.includes(now.stop) && onEmptySky(at))
        return { kind: 'stir' };
      return null;
    },
    begin(grab) {
      const now = read();
      // A finger takes over from the keys: what they still held is let go first (a sun or planet grab takes it anyway).
      if (keyTimer !== undefined) {
        if (grab.kind === 'stir') releaseKeyHold();
        else clearKeys();
      }
      keyStir = null;
      grabbed = grab;
      if (grab.kind === 'stir') {
        tell('stirring the dust');
        return;
      }
      if (now.systemId === null) return;
      play = grab.kind === 'sun' ? grabSun(playAt(now.systemId)) : grabPlanet(playAt(now.systemId), grab.id);
      tell(grab.kind === 'sun' ? 'sun held' : 'planet pulled');
      settleStill();
    },
    move(dx, dy, at) {
      if (grabbed === null) return;
      if (grabbed.kind === 'stir') {
        stir = at;
        publish();
        return;
      }
      if (play === null) return;
      play = grabbed.kind === 'sun' ? moveSun(play, dx, dy) : pullPlanet(play, dx, dy);
      settleStill();
    },
    letGo() {
      if (grabbed === null) return;
      if (grabbed.kind === 'stir') stir = null;
      else if (play !== null) play = grabbed.kind === 'sun' ? letGoSun(play) : letGoPlanet(play);
      tell(grabbed.kind === 'stir' ? 'dust let go' : `${grabbed.kind} let go → home`);
      grabbed = null;
      settleStill();
    },
    frame(dt, isFlying, sunNow) {
      flying = isFlying;
      sun = sunNow;
      if (keyStir !== null) {
        keyStir.left -= dt;
        keyStir.turn += (dt / STIR_KEY_SECONDS) * STIR_KEY_TURNS * 2 * Math.PI;
        const { width, height } = read().size;
        stir =
          keyStir.left > 0
            ? {
                x: width / 2 + Math.cos(keyStir.turn) * STIR_KEY_RADIUS,
                y: height / 2 + Math.sin(keyStir.turn) * STIR_KEY_RADIUS,
              }
            : null;
        if (keyStir.left <= 0) keyStir = null;
      }
      const now = read();
      if (play !== null) {
        play = stepStarPlay(play, dt, now.reducedMotion);
        if (holding(play) === null && starPlayAtRest(play)) play = null;
      }
      publish(now);
    },
    key(name) {
      const now = read();
      const lower = name.length === 1 ? name.toLowerCase() : '';
      // A finger holding something has it: the keys' pause must not let go of it under the finger.
      if (!now.play || flying || lower === '' || grabbed !== null) return false;
      const sunKey = SUN_KEYS[lower];
      if (sunKey !== undefined && now.stop === 'star' && now.systemId !== null) {
        if (play === null || holding(play) !== 'sun') play = grabSun(playAt(now.systemId));
        play = moveSun(play, sunKey[0] * SUN_KEY_STEP, sunKey[1] * SUN_KEY_STEP);
        tell('sun moved by the keys');
        settleStill();
        letGoLater();
        return true;
      }
      if (lower === 'p' && now.stop === 'star' && now.systemId !== null) {
        // The planet nearest the middle of the screen, pulled straight out from its sun.
        const middle = { x: now.size.width / 2, y: now.size.height / 2 };
        const planet = planets(now).sort(
          (a, b) => Math.hypot(a.x - middle.x, a.y - middle.y) - Math.hypot(b.x - middle.x, b.y - middle.y),
        )[0];
        if (planet === undefined) return false;
        const from = sun ?? middle;
        const length = Math.hypot(planet.x - from.x, planet.y - from.y) || 1;
        play = grabPlanet(playAt(now.systemId), planet.id);
        play = pullPlanet(
          play,
          ((planet.x - from.x) / length) * PLANET_KEY_PULL,
          ((planet.y - from.y) / length) * PLANET_KEY_PULL,
        );
        tell('planet pulled by the key');
        settleStill();
        letGoLater();
        return true;
      }
      if (lower === 't' && DUST_STOPS.includes(now.stop)) {
        // Stirring is motion itself: under reduced motion the key is heard and nothing swirls.
        if (!now.reducedMotion) keyStir = { left: STIR_KEY_SECONDS, turn: 0 };
        tell('dust stirred by the key');
        return true;
      }
      return false;
    },
    placeChanged() {
      clearKeys();
      play = null;
      grabbed = null;
      stir = null;
      keyStir = null;
      publish();
    },
    dispose() {
      clearKeys();
    },
  };
}
