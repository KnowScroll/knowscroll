import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { PanResponder, Platform, Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { universe } from '@knowscroll/design-tokens';
import { Text, useDisplay } from '@knowscroll/ui';
import { useDocumentTitle } from '../../platform/document-title';
import type { Vec3 } from '../universe/space/camera-rig';
import { clamp, lerp, smooth } from '../universe/space/paint';
import type { SpaceFailure } from '../universe/space/space-surface';
import { flightAt, type FlightPlan } from '../universe/voyage/flight';
import { HEART, planFallIn, runAt, type FallRun, type FallStep } from '../universe/voyage/galaxy/fall-run';
import { GalaxyFallLayer, holeOfDrawn, type FallGalaxy } from '../universe/voyage/galaxy/galaxy-fall-layer';
import { planGalaxyFlight } from '../universe/voyage/galaxy/galaxy-flights';
import { FIRST_LOOK, type Look } from '../universe/voyage/galaxy/inside-field';
import { useGalaxyFall, type FallExit } from '../universe/voyage/galaxy/use-galaxy-fall';
import { lightNameShare, planetNameShare, thrustStep } from '../universe/voyage/galaxy/galaxy-look';
import type { GalaxyAnchor, GalaxyFrame, GalaxyWorld } from '../universe/voyage/galaxy/galaxy-renderer';
import { MOMENT_TAIL } from '../universe/voyage/galaxy/galaxy-moment';
import { MOMENT_LEAD, useGalaxyMoment } from '../universe/voyage/galaxy/galaxy-moment-play';
import { MomentCaption, MomentSkip } from '../universe/voyage/galaxy/galaxy-moment-parts';
import { GALAXY_TURN_PER_POINT, GALAXY_TURN_RATE, starSlot } from '../universe/voyage/galaxy/galaxy-shape';
import { GalaxyStage, type GalaxyStageDraw } from '../universe/voyage/galaxy/galaxy-stage';
import {
  galaxyChain,
  galaxyDistances,
  leanFor,
  placeOnGalaxy,
  formerStarDistance,
  planetOnDisc,
  sameTarget,
  SCALE_A,
  SCALE_B,
  stepIn,
  stepOut,
  targetKey,
  type GalaxyDistances,
  type GalaxyPlaces,
  type GalaxyStop,
  type GalaxyTarget,
} from '../universe/voyage/galaxy/galaxy-stops';
import { STOPS, type Stop } from '../universe/voyage/ladder';
import { HoleCard } from '../universe/voyage/galaxy/galaxy-heart';
import { LevelRail } from '../universe/voyage/level-rail';
import { railOf } from '../universe/voyage/rail-stops';
import { scopeOf } from '../universe/voyage/stage-keys';
import { useStageKeys } from '../universe/voyage/use-stage-keys';
import { readFallParams, fallFilmSeconds } from './galaxy-gallery-fall-params';
import { sampleGalaxy, type GalaxyFixture } from './galaxy-gallery-fixtures';
import { readGalaxyParams, type NamedStop } from './galaxy-gallery-params';
import { MomentReplay, momentWords } from './galaxy-moment-review';
import { readMomentParams } from './galaxy-moment-params';
import { insideStarsOf } from './galaxy-gallery-questions';
import { PlaceButton, PlainGalaxy, ThrustVignette, WrittenNames, type ShownPlace } from './galaxy-gallery-parts';

/** A key press turns the galaxy this far (a 20-point drag). */
const KEY_TURN = 20 * GALAXY_TURN_PER_POINT;
const DESKTOP_FROM = 1024;
/** Steps of the fall that hide the galaxy behind something opaque, so it is not drawn while they last. */
const COVERING: ReadonlySet<FallStep> = new Set(['plunge', 'inside', 'jet']);
/** The galaxy's own stop: where the fall starts from, and where the way out leads. */
const GALAXY_STOP: GalaxyTarget = { stop: 'galaxy', star: null };
/** Film mode: the scene time at film time 0, and how long the camera rests before a filmed flight leaves. */
const FILM_START = 4;
const FILM_LEAD = 0.4;

interface Flight {
  readonly plan: FlightPlan;
  readonly from: GalaxyTarget;
  readonly to: GalaxyTarget;
  readonly startedAt: number;
}

/** The ladder's stop a galaxy stop is on, for the rail and what it names. */
const ladderStop = (stop: GalaxyStop): Stop =>
  stop === 'cluster' || stop === 'star' || stop === 'planet' || stop === 'ground' ? stop : 'galaxy';

/** The first look inside: the prototype's, or the one the address names for a still. */
const firstLook = (named: readonly [number, number] | null): Look =>
  named === null ? FIRST_LOOK : { yaw: named[0], pitch: named[1], touched: true };

/** A stop named in the address, as a target: names looked up, the first star and planet where none is named. */
function resolve(named: NamedStop, fixture: GalaxyFixture): GalaxyTarget {
  if (named.stop !== 'star' && named.stop !== 'planet' && named.stop !== 'ground')
    return { stop: named.stop, star: null };
  const star = Math.max(
    0,
    fixture.stars.findIndex((each) => each.name === named.star),
  );
  if (named.stop === 'star') return { stop: 'star', star };
  const planet = Math.max(
    0,
    fixture.stars[star]!.planets.findIndex((each) => each.name === named.planet),
  );
  return { stop: named.stop, star, planet };
}

/** The words at a stop (the prototype's `sync()`, map section 1.2). */
function wordsAt(target: GalaxyTarget, fixture: GalaxyFixture) {
  const star = target.star === null ? undefined : fixture.stars[target.star];
  const planet = star?.planets[target.planet ?? 0];
  switch (target.stop) {
    case 'cluster':
      return { title: fixture.clusterName, line: 'A cluster', back: null };
    case 'galaxy':
      return {
        title: fixture.name,
        line: `A galaxy · ${fixture.stars.length} stars turning round one black hole`,
        back: fixture.clusterName,
      };
    case 'heart':
      return { title: `The heart of ${fixture.name}`, line: 'At the event horizon', back: fixture.name };
    case 'star': {
      const planets = star?.planets.length ?? 0;
      return {
        title: star?.name ?? '',
        line: `A star in ${fixture.name} · ${planets === 1 ? '1 planet' : `${planets} planets`}`,
        back: fixture.name,
      };
    }
    case 'planet':
      return { title: planet?.name ?? '', line: `A planet of ${star?.name ?? ''}`, back: star?.name ?? null };
    case 'ground':
      return { title: planet?.name ?? '', line: `On the ground · ${star?.name ?? ''}`, back: planet?.name ?? null };
  }
}

const destinationName = (target: GalaxyTarget, fixture: GalaxyFixture): string => wordsAt(target, fixture).title;

/** A flight from `from` to `to`, leaving now from where the camera is. `again`: flown to before, so quicker. */
function flightTo(
  from: GalaxyTarget,
  to: GalaxyTarget,
  now: { readonly t: number; readonly focus: Vec3; readonly distance: number },
  places: GalaxyPlaces,
  distances: GalaxyDistances,
  again: boolean,
): Flight {
  return { plan: planGalaxyFlight(from, to, now, places, distances, again), from, to, startedAt: now.t };
}

/** Which places have a button at this stop (a flight has none: a tap skips it). */
function buttonShown(anchor: GalaxyAnchor, target: GalaxyTarget, fixture: GalaxyFixture): boolean {
  if (!anchor.visible) return false;
  const inStar = target.star === null ? null : fixture.stars[target.star]?.id;
  switch (anchor.kind) {
    case 'galaxy':
    case 'neighbour':
      return target.stop === 'cluster';
    case 'heart':
      return target.stop === 'galaxy';
    case 'star':
      return target.stop === 'galaxy' || target.stop === 'heart';
    case 'planet':
      return (target.stop === 'star' || target.stop === 'planet') && anchor.starId === inStar;
  }
}

/**
 * How strongly each place's name is written, by its size on screen and how much of the galaxy shows (`galaxy-look.ts`):
 * names fade in and out across a flight rather than appearing at its end.
 */
function nameShare(
  anchor: GalaxyAnchor,
  draw: GalaxyStageDraw,
  inside: string | null | undefined,
  flightShare: number,
): number {
  const { look } = draw.drawn;
  if (!anchor.visible) return 0;
  switch (anchor.kind) {
    case 'galaxy':
      return look.galaxyName;
    case 'neighbour':
      return look.neighbours * (1 - look.hole);
    case 'heart':
      // Written only at rest, as the prototype's: it fades out as a flight leaves and in as one lands.
      return look.heartName * flightShare;
    case 'star':
      return look.starNames * lightNameShare(anchor.radiusPx);
    case 'planet':
      // A planet is named round its own star, until it is the globe the header names.
      return anchor.starId === inside ? planetNameShare(anchor.radiusPx) * (1 - smooth(50, 90, anchor.radiusPx)) : 0;
  }
}

declare global {
  interface Window {
    /** Film mode (gallery only): step the page through time, and know which time was drawn. */
    __galaxyFilm?: { seek: (seconds: number) => void; drawnT: number | null; seconds: number };
    /** The gaps between frames drawn in real time, for the frame numbers (gallery only). */
    __galaxyGaps?: { gapMs: number; flying: boolean; to: string; step?: string }[];
  }
}

/**
 * `?scene=galaxy` of the developer space gallery (#928): a galaxy and its black hole over labelled sample data, for the
 * owner's "keep" before any universe has one. Machine learning has outgrown one star: its four topics are stars on its
 * arms, round a black hole, in a cluster with three ordinary stars, which step back while you are at the galaxy.
 *
 * Tap a star to fly there (a flight between two stars climbs to the galaxy and falls back), a planet of it, then the
 * planet again to land; tap the black hole for its card, which also flies close to it; tap the galaxy's name from its
 * cluster to go in. Drag, or the arrow keys or J and L, turn the galaxy; `+` and `-` move a stop; Escape and the Back
 * pill go back up. A place flown to before is reached in 0.55 of the time. Reduced motion draws one still frame per
 * input and cuts every flight.
 *
 * `stop`, `star`, `planet`, `scale=b` (the prototype's ratio, for comparison), `t` (a still at that time), `turn`,
 * `card=1`, `gl=0` (the plain list), `readout=1` (the frame numbers), `from` with `q` (a still part way through a flight)
 * or `film=1` (stepped through time from the browser, for clips).
 *
 * `moment=1` plays the moment a star becomes a galaxy as the page opens (#984; `galaxy-moment-params.ts`,
 * `voyage/galaxy/galaxy-moment-play.ts`): a tap, Escape or the Skip chip goes to its end, and under reduced motion it is two stills.
 * `stars=3|4|6` sets how many stars the galaxy has.
 */
export function GalaxyGalleryPage() {
  const raw = useLocalSearchParams<Record<string, string>>();
  const params = readGalaxyParams(raw);
  const { moment: momentWanted, stars: starCount, skip: skipAfter } = readMomentParams(raw);
  const fallParams = readFallParams(raw);
  const fixture = useMemo(() => sampleGalaxy(starCount), [starCount]);
  useDocumentTitle(`${fixture.name} · KnowScroll`);
  const { reducedMotion } = useDisplay();
  const motion = !reducedMotion;
  const scale = params.scale === 'b' ? SCALE_B : SCALE_A;
  // The star it was is built only where the moment is played.
  const world: GalaxyWorld = useMemo(() => {
    const { before, ...galaxy } = fixture;
    return { ...galaxy, scale, ...(momentWanted ? { before } : {}) };
  }, [fixture, scale, momentWanted]);

  const [size, setSize] = useState({ width: 390, height: 844 });
  const onLayout = (event: LayoutChangeEvent): void => {
    const { width, height } = event.nativeEvent.layout;
    if (width > 0 && height > 0) setSize({ width, height });
  };
  const desktop = size.width >= DESKTOP_FROM;
  const distances = useMemo(() => galaxyDistances(scale, size), [scale, size]);

  const fixedFlightWanted = params.from !== null && (params.q !== null || params.film);
  /** `from` alone: the page opens there and flies to `stop` as soon as it has drawn. */
  const opensFlying = params.from !== null && !fixedFlightWanted;
  const flyOnOpen = useRef(opensFlying);
  const [target, setTarget] = useState<GalaxyTarget>(() =>
    resolve(opensFlying && params.from !== null ? params.from : params.at, fixture),
  );
  const [liveFlight, setFlight] = useState<Flight | null>(null);
  const [turnByHand, setTurnByHand] = useState(params.turn);
  /** The turn of a drag still under the finger, added to `turnByHand` when it lifts. */
  const [dragTurn, setDragTurn] = useState(0);
  const [card, setCard] = useState(params.card);
  const [note, setNote] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [frame, setFrame] = useState<GalaxyStageDraw | null>(null);
  const [stats, setStats] = useState({ interval: 0, draw: 0 });
  const [thrust, setThrust] = useState(0);
  /** The galaxy's own canvas, which the fall copies to smear the frame toward the black hole. */
  const [galaxyCanvas, setGalaxyCanvas] = useState<HTMLCanvasElement | null>(null);
  const [filmT, setFilmT] = useState(0);
  /** The camera as last drawn, so a flight leaves from where it really is. */
  const camera = useRef<{ t: number; focus: Vec3; distance: number } | null>(null);
  /** Places flown to before (the prototype's `seen`): a flight back to one is quicker. */
  const seen = useRef(
    new Set<string>([targetKey(target), ...(params.again ? [targetKey(resolve(params.at, fixture))] : [])]),
  );

  /** The fall as one still: its step, `q` of the way through it. */
  const fallStill = fallParams !== null && params.q !== null && !params.film;
  const playing = motion && params.t === null && !fixedFlightWanted && !params.film && params.gl && !fallStill;
  const stillT = params.film ? FILM_START + filmT : (params.t ?? FILM_START);
  /** The moment a star becomes a galaxy (#984), where the address asks for one; null otherwise. */
  const play = useGalaxyMoment({
    play: momentWanted,
    before: fixture.before,
    shape: fixture.shape,
    scale,
    reducedMotion,
    openedAt: FILM_START,
    skipAfter,
  });
  const momentShown = play?.last();
  const momentOn = momentShown !== undefined && !momentShown.done;

  const turnAt = useCallback(
    (t: number) => fixture.shape.phase + turnByHand + dragTurn + (motion ? GALAXY_TURN_RATE * t : 0),
    [fixture, turnByHand, dragTurn, motion],
  );
  const placesAt = useCallback(
    (t: number): GalaxyPlaces => {
      const centre: Vec3 = [fixture.centre.x, 0, fixture.centre.z];
      const pose = { centre, radius: scale.radius, lean: leanFor(fixture.shape.tilt), turn: turnAt(t) };
      const slots = fixture.stars.map((_, ordinal) => starSlot(ordinal, fixture.shape));
      return {
        cluster: [0, 0, 0],
        galaxy: centre,
        stars: slots.map((slot) => placeOnGalaxy(slot, pose)),
        planets: fixture.stars.map((star, ordinal) =>
          star.planets.map((_, index) => placeOnGalaxy(planetOnDisc(slots[ordinal]!, star, index, t, scale), pose)),
        ),
      };
    },
    [fixture, scale, turnAt],
  );

  // The fall into the black hole (#983). The address may fix one: a still, a film, or one that plays as the page opens.
  /** When a fall fixed by the address begins: a film's lead after its first frame, a still's own time, or as the page opens. */
  const fixedAt = params.film ? FILM_START + FILM_LEAD : fallStill ? stillT : FILM_START;
  const fixedFall = useMemo((): FallRun | null => {
    if (fallParams === null) return null;
    const places = placesAt(fixedAt);
    const here = { t: fixedAt, focus: places.galaxy, distance: distances.galaxy };
    const plan =
      motion && fallParams.start === 'in' ? planFallIn(GALAXY_STOP, here, places, distances, params.again) : null;
    const star = fixture.stars.findIndex((each) => each.name === fallParams.to);
    const to: GalaxyTarget = star >= 0 ? { stop: 'star', star } : GALAXY_STOP;
    const progress = fallStill || params.film ? (params.q ?? 0) : 0;
    return runAt(fallParams.start, progress, fixedAt, GALAXY_STOP, plan, !motion, to);
  }, [fallParams, fixedAt, params.film, params.q, params.again, fallStill, placesAt, distances, motion, fixture]);
  const fall = useGalaxyFall({
    fixed: fixedFall,
    firstLook: firstLook(fallParams?.look ?? null),
    mode: fallParams?.shader ?? 'auto',
    motion,
    distances,
    placesAt,
    camera: () => camera.current,
    t: frame?.t ?? null,
    seen: (place) => seen.current.has(targetKey(place)),
    onBegin: () => {
      setCard(false);
      setNote(null);
      setFlight(null);
      setTarget(HEART);
    },
    onExit: (exit: FallExit) => {
      setTurnByHand((now) => now + exit.turn);
      setTarget(exit.to);
      seen.current.add(targetKey(exit.to));
      setFlight(motion ? { plan: exit.plan, from: exit.from, to: exit.to, startedAt: exit.startedAt } : null);
    },
  });
  const {
    back: fallBack,
    key: fallKey,
    cameraAt: fallCameraAt,
    tick: fallTick,
    noteGap: fallNoteGap,
    run: fallRun,
    moment: fallMoment,
  } = fall;
  const galaxyOfFall: FallGalaxy = useMemo(
    () => ({ name: fixture.name, question: fixture.question, shape: fixture.shape, stars: insideStarsOf(fixture) }),
    [fixture],
  );

  // A flight fixed by the address (`from`): a still part way through it (`q`), or the one a film plays. A film's flight
  // is planned once, when it leaves; a still's, at the still's own time.
  const plannedAt = params.film ? FILM_START + FILM_LEAD : stillT;
  const fixedFlight = useMemo((): Flight | null => {
    if (params.from === null || (params.q === null && !params.film)) return null;
    const from = resolve(params.from, fixture);
    const places = placesAt(plannedAt);
    const launch = galaxyChain(from, places, distances)[0]!;
    const flown = flightTo(
      from,
      resolve(params.at, fixture),
      { t: plannedAt, focus: launch.point, distance: launch.distance },
      places,
      distances,
      params.again,
    );
    return params.film ? flown : { ...flown, startedAt: plannedAt - (params.q ?? 0) * flown.plan.seconds };
  }, [params.from, params.q, params.film, params.at, params.again, fixture, placesAt, distances, plannedAt]);
  const flight = fixedFlight ?? liveFlight;

  const lastT = useRef<number | null>(null);
  const frameAt = useCallback(
    (t: number): GalaxyFrame => {
      const places = placesAt(t);
      let focus: Vec3;
      let distance: number;
      let heldAt: number;
      let flying = false;
      const forming = play?.at(t);
      // The fall holds the camera from the flight in until the jet is over.
      const held = fallCameraAt(t, places);
      if (forming !== undefined && !forming.done) {
        // The moment a star becomes a galaxy: the camera is the moment's, from the star's stop to the galaxy's.
        focus = places.galaxy;
        distance = Math.exp(lerp(Math.log(formerStarDistance(size)), Math.log(distances.galaxy), forming.camera));
        heldAt = lerp(STOPS.star.heldAt, STOPS.galaxy.heldAt, clamp(forming.camera));
        flying = true;
      } else if (held !== null) {
        focus = held.camera.focus;
        distance = held.camera.distance;
        heldAt = STOPS.galaxy.heldAt;
        flying = held.camera.flying;
      } else if (flight !== null && t >= flight.startedAt) {
        const now = flightAt(
          flight.plan,
          t - flight.startedAt,
          galaxyChain(flight.from, places, distances),
          galaxyChain(flight.to, places, distances),
        );
        focus = now.focus;
        distance = now.distance;
        heldAt = lerp(STOPS[ladderStop(flight.from.stop)].heldAt, STOPS[ladderStop(flight.to.stop)].heldAt, now.q);
        flying = !now.done;
      } else {
        const resting = flight !== null ? flight.from : target;
        const link = galaxyChain(resting, places, distances)[0]!;
        focus = link.point;
        distance = link.distance;
        heldAt = STOPS[ladderStop(resting.stop)].heldAt;
      }
      const dt = lastT.current === null || play?.cut() === true ? 0 : Math.min(0.1, Math.max(0, t - lastT.current));
      lastT.current = t;
      camera.current = { t, focus, distance };
      // Near a planet (the one flown to or from, or the one you are at), the camera turns toward its day side.
      const near = [flight?.to, flight?.from, target].find(
        (each) => each !== undefined && (each.stop === 'planet' || each.stop === 'ground'),
      );
      const dayside =
        near === undefined || near.star === null
          ? undefined
          : {
              star: near.star,
              index: near.planet ?? 0,
              planet: places.planets[near.star]?.[near.planet ?? 0] ?? focus,
              sun: places.stars[near.star] ?? focus,
              share: smooth(Math.log(distances.star), Math.log(distances.planet), Math.log(distance)),
            };
      return {
        t,
        dt,
        motion,
        flying,
        focus,
        distance,
        heldAt,
        turn: turnAt(t) + (held?.turn ?? 0),
        distances,
        ...(dayside === undefined ? {} : { dayside }),
        ...(forming === undefined ? {} : { moment: forming }),
      };
    },
    [placesAt, target, flight, distances, motion, turnAt, fallCameraAt, play, size],
  );

  const lastDraw = useRef<{ atMs: number; t: number; logDistance: number } | null>(null);
  const onDrawn = useCallback(
    (draw: GalaxyStageDraw) => {
      setFrame(draw);
      fallTick(draw.t);
      const previous = lastDraw.current;
      const now = camera.current;
      const logDistance = Math.log(now?.distance ?? 1);
      lastDraw.current = { atMs: draw.atMs, t: draw.t, logDistance };
      const flying =
        (flight !== null && draw.t >= flight.startedAt && draw.t - flight.startedAt < flight.plan.seconds) ||
        play?.last()?.done === false;
      if (previous !== null) {
        const dt = draw.t - previous.t;
        if (dt > 0)
          setThrust((value) => thrustStep(value, (logDistance - previous.logDistance) / dt, dt, flying, reducedMotion));
        setStats((value) => ({
          interval: lerp(value.interval, draw.atMs - previous.atMs, 0.1),
          draw: lerp(value.draw, draw.drawMs, 0.1),
        }));
        if (playing) fallNoteGap(draw.atMs - previous.atMs);
        if (playing && Platform.OS === 'web')
          (window.__galaxyGaps ??= []).push({
            gapMs: draw.atMs - previous.atMs,
            flying,
            to: flight === null ? targetKey(target) : targetKey(flight.to),
            ...(fallMoment === null ? {} : { step: fallMoment.step }),
          });
      }
      if (liveFlight !== null && draw.t - liveFlight.startedAt >= liveFlight.plan.seconds) {
        seen.current.add(targetKey(liveFlight.to));
        setFlight(null);
      }
    },
    [flight, liveFlight, playing, reducedMotion, target, fallNoteGap, fallMoment, fallTick, play],
  );
  // Film mode: the frame is on the screen, the fall's marks over it too, once this commit's effects have run.
  useEffect(() => {
    if (params.film && Platform.OS === 'web' && window.__galaxyFilm && frame !== null)
      window.__galaxyFilm.drawnT = frame.t;
  }, [params.film, frame]);

  // Film mode: the browser steps the page through time and waits for each frame to be drawn. The object is made once,
  // so the time last drawn survives a re-plan of the flight (a layout).
  useEffect(() => {
    if (!params.film || Platform.OS !== 'web') return;
    window.__galaxyFilm ??= { seek: (seconds) => setFilmT(seconds), drawnT: null, seconds: 8 };
    window.__galaxyFilm.seek = (seconds) => setFilmT(seconds);
    window.__galaxyFilm.seconds =
      fixedFall !== null && fallParams !== null
        ? FILM_LEAD + fallFilmSeconds(fallParams.start, fallParams.only, fixedFall.plan)
        : fixedFlight === null
          ? 8
          : FILM_LEAD + fixedFlight.plan.seconds + 0.8;
    // A moment is filmed to the end of its caption.
    if (play !== null) window.__galaxyFilm.seconds = MOMENT_LEAD + play.plan.seconds + MOMENT_TAIL + 0.3;
  }, [params.film, fixedFlight, fixedFall, fallParams, play]);

  /** Goes to `to`: a flight from where the camera is, or a cut under reduced motion. */
  const go = useCallback(
    (to: GalaxyTarget) => {
      setNote(null);
      if (play?.last()?.done === false) return;
      if (sameTarget(to, target) && flight === null) return;
      const from = flight?.to ?? target;
      setTarget(to);
      setCard(false);
      const now = camera.current;
      if (!motion || now === null) {
        seen.current.add(targetKey(to));
        setFlight(null);
        return;
      }
      setFlight(flightTo(from, to, now, placesAt(now.t), distances, seen.current.has(targetKey(to))));
    },
    [target, flight, motion, placesAt, distances, play],
  );

  // `from` alone: once the first frame is drawn, the camera leaves for `stop`.
  useEffect(() => {
    if (!flyOnOpen.current || frame === null) return;
    flyOnOpen.current = false;
    go(resolve(params.at, fixture));
  }, [frame, go, params.at, fixture]);

  const back = useCallback(() => {
    // Escape never cancels the promotion (the galaxy already exists): while the moment plays it goes to its end.
    if (play?.last()?.done === false) {
      play.skip();
      return;
    }
    if (fallBack()) return;
    if (card) {
      setCard(false);
      return;
    }
    const up = stepOut(target);
    if (up !== null) go(up);
  }, [card, target, go, fallBack, play]);

  const anchors = useMemo(() => frame?.drawn.anchors ?? [], [frame]);
  /** The star (or a planet of the star you are at) nearest the middle of the screen, for `+`. */
  const nearest = useCallback(
    (kind: 'star' | 'planet'): number => {
      const inStar = target.star === null ? null : fixture.stars[target.star];
      let best = 0;
      let bestMiss = Infinity;
      for (const anchor of anchors) {
        if (anchor.kind !== kind || (kind === 'planet' && anchor.starId !== inStar?.id)) continue;
        const index =
          kind === 'star'
            ? fixture.stars.findIndex((star) => star.id === anchor.id)
            : (inStar?.planets.findIndex((planet) => planet.id === anchor.id) ?? -1);
        const miss = Math.hypot(anchor.x - size.width / 2, anchor.y - size.height / 2);
        if (index >= 0 && miss < bestMiss) {
          best = index;
          bestMiss = miss;
        }
      }
      return best;
    },
    [anchors, size, fixture, target],
  );

  const turnable = target.stop === 'galaxy' || target.stop === 'heart';
  const turn = useCallback((by: number) => setTurnByHand((now) => now + by), []);

  // The keys go through the Universe's own scoped listener (#943): only while the keyboard is inside this screen.
  const root = useRef<ComponentRef<typeof View>>(null);
  const screen = useCallback(() => root.current as unknown as HTMLElement | null, []);
  const take = useCallback(
    (key: string): boolean => {
      if (play?.last()?.done === false) return false;
      if (fallKey(key)) return true;
      // While you fall, or are inside, the keys that move a stop or turn the galaxy are not for it.
      if (fallRun !== null) return false;
      if (key === '+' || key === '=') {
        const next = stepIn(target, nearest(target.stop === 'star' ? 'planet' : 'star'));
        if (next !== null) go(next);
        return true;
      }
      if (key === '-' || key === '_') {
        const next = stepOut(target);
        if (next !== null) go(next);
        return true;
      }
      if (!turnable) return false;
      if (key === 'ArrowLeft' || key === 'j' || key === 'J') turn(-KEY_TURN);
      else if (key === 'ArrowRight' || key === 'l' || key === 'L') turn(KEY_TURN);
      else return false;
      return true;
    },
    [target, nearest, go, turnable, turn, fallKey, fallRun, play],
  );
  useStageKeys(take, params.gl && failure === null, screen);
  // Escape is Back's, not the stage's (`stage-keys.ts` leaves it): heard only inside this screen, as the stage's keys are.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const onKey = (event: KeyboardEvent): void => {
      const element = screen();
      if (
        event.key !== 'Escape' ||
        event.defaultPrevented ||
        element === null ||
        !scopeOf(element).contains(event.target)
      )
        return;
      event.preventDefault();
      back();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [back, screen]);

  // One finger turns the galaxy (the prototype's `ph += dx * 0.006`); elsewhere a drag does nothing here.
  const responder = useMemo(() => {
    const lift = (dx: number): void => {
      turn(dx * GALAXY_TURN_PER_POINT);
      setDragTurn(0);
    };
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_event, gesture) => turnable && !momentOn && Math.abs(gesture.dx) > 6,
      onPanResponderMove: (_event, gesture) => setDragTurn(gesture.dx * GALAXY_TURN_PER_POINT),
      onPanResponderRelease: (_event, gesture) => lift(gesture.dx),
      onPanResponderTerminate: (_event, gesture) => lift(gesture.dx),
    });
  }, [turnable, turn, momentOn]);

  // Until a flight leaves, the header still names where you are.
  const leaving = flight !== null && frame !== null && frame.t < flight.startedAt;
  const heading = leaving ? flight.from : (flight?.to ?? target);
  const words = momentOn ? momentWords(momentShown, fixture) : (fall.wordsFor(fixture) ?? wordsAt(heading, fixture));
  const rail = railOf(ladderStop(target.stop), {
    otherUniverses: false,
    ground: true,
    groups: true,
    galaxy: true,
  }).filter((stop) => stop.stop !== 'supercluster');
  const onRail = (stop: Stop): void => {
    if (stop === 'cluster' || stop === 'galaxy') go({ stop, star: null });
    else if (stop === 'star' && target.star !== null) go({ stop: 'star', star: target.star });
    else if ((stop === 'planet' || stop === 'ground') && target.star !== null)
      go({ stop, star: target.star, planet: target.planet ?? 0 });
  };
  const redraw = `${target.stop}|${target.star ?? ''}|${target.planet ?? ''}|${(turnByHand + dragTurn).toFixed(4)}|${size.width}x${size.height}|${card ? 1 : 0}|${fall.run === null ? 0 : 1}|${play?.still ?? ''}`;

  if (!params.gl || failure !== null) return <PlainGalaxy fixture={fixture} failure={failure} />;

  const flying =
    flight !== null &&
    frame !== null &&
    frame.t >= flight.startedAt &&
    frame.t - flight.startedAt < flight.plan.seconds;
  const inside = heading.star === null ? null : fixture.stars[heading.star]?.id;
  const flightQ = flying && flight !== null && frame !== null ? (frame.t - flight.startedAt) / flight.plan.seconds : 1;
  /** 1 at rest, fading out over the first fifth of a flight and back in over its last. */
  const restShare = flying ? Math.max(1 - smooth(0, 0.2, flightQ), smooth(0.8, 1, flightQ)) : 1;
  const falling = fall.run !== null;
  const named: ShownPlace[] =
    frame === null || falling
      ? []
      : anchors.map((anchor) => ({ anchor, share: nameShare(anchor, frame, inside, restShare) }));
  const buttons = flying || falling || momentOn ? [] : anchors.filter((anchor) => buttonShown(anchor, target, fixture));
  const press = (anchor: GalaxyAnchor): void => {
    if (anchor.kind === 'galaxy') go({ stop: 'galaxy', star: null });
    else if (anchor.kind === 'heart') {
      go({ stop: 'heart', star: null });
      setCard(true);
    } else if (anchor.kind === 'star')
      go({ stop: 'star', star: fixture.stars.findIndex((star) => star.id === anchor.id) });
    else if (anchor.kind === 'planet' && target.star !== null) {
      const planet = fixture.stars[target.star]!.planets.findIndex((each) => each.id === anchor.id);
      // A planet you are at is landed on; another is flown to.
      const landing = target.stop === 'planet' && target.planet === planet;
      go({ stop: landing ? 'ground' : 'planet', star: target.star, planet });
    } else setNote(`${anchor.name} is an ordinary star of ${fixture.clusterName}.`);
  };
  const heldAt = STOPS[ladderStop(heading.stop)].heldAt;
  /** The white flash as you come out of the jet: it fades by 0.03 to the power of the seconds (gone in about 1.3). */
  const flash = fall.flashSince === null || frame === null ? 0 : Math.pow(0.03, Math.max(0, frame.t - fall.flashSince));

  return (
    <View ref={root} testID="galaxy-page" style={styles.page} onLayout={onLayout}>
      <View style={StyleSheet.absoluteFill} {...responder.panHandlers}>
        <GalaxyStage
          world={world}
          frameAt={frameAt}
          playing={playing}
          stillT={stillT}
          redraw={redraw}
          onDrawn={onDrawn}
          onFailure={(reason: SpaceFailure, detail?: string) => setFailure(detail ? `${reason}: ${detail}` : reason)}
          onCanvas={setGalaxyCanvas}
          covered={fallMoment !== null && COVERING.has(fallMoment.step)}
        />
      </View>
      <ThrustVignette thrust={thrust} size={size} heldAt={heldAt} />
      <WrittenNames places={named} />
      {buttons.map((anchor) => (
        <PlaceButton key={anchor.id} anchor={anchor} onPress={() => press(anchor)} />
      ))}
      {fall.run === null ? null : (
        <GalaxyFallLayer
          run={fall.run}
          t={frame?.t ?? stillT}
          size={size}
          desktop={desktop}
          motion={motion}
          galaxy={galaxyOfFall}
          hole={holeOfDrawn(frame?.drawn ?? null)}
          look={fall.look}
          onDragStart={fall.startDrag}
          onDrag={fall.drag}
          smearFrom={galaxyCanvas}
          smear={fallParams?.smear ?? true}
          flat={fall.flat}
          keepShaderBuffer
          onSkip={fall.skip}
          onLeave={fall.leave}
          onShaderFailure={fall.onShaderFailure}
        />
      )}
      <View style={[styles.header, { paddingTop: desktop ? 20 : 54 }]} pointerEvents="box-none">
        {words.back === null ? null : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Back to ${words.back}`}
            onPress={back}
            style={styles.backPill}
            testID="galaxy-back"
          >
            <Text variant="uiS" color={universe.ink}>{`‹ ${words.back}`}</Text>
          </Pressable>
        )}
        <Text variant="heading" color={universe.label} style={styles.title} heading={1}>
          {words.title}
        </Text>
        <Text variant="label" color={universe.label2}>
          {words.line}
        </Text>
        {flying && flight !== null ? (
          <Text variant="label" color={universe.focus} testID="galaxy-flight">
            {`→ ${destinationName(flight.to, fixture)} · tap to skip`}
          </Text>
        ) : null}
      </View>
      {falling || momentOn ? null : <LevelRail stops={rail} height={size.height} desktop={desktop} onGo={onRail} />}
      {flying && liveFlight !== null ? (
        // A tap during a flight skips it: the camera is there at once.
        <Pressable
          accessibilityLabel="Skip the flight"
          style={StyleSheet.absoluteFill}
          onPress={() => {
            seen.current.add(targetKey(liveFlight.to));
            setFlight(null);
          }}
          testID="galaxy-skip"
        />
      ) : null}
      {momentShown !== undefined && momentShown.caption.line !== 0 ? (
        <MomentCaption line={momentShown.caption.line} opacity={momentShown.caption.opacity} subject={fixture.name} />
      ) : null}
      {play !== null && momentOn ? <MomentSkip onSkip={play.skip} reducedMotion={reducedMotion} /> : null}
      {play !== null && !momentOn && frame !== null ? <MomentReplay onReplay={play.replay} /> : null}
      {note === null ? null : (
        <View style={styles.note} accessibilityLiveRegion="polite">
          <Text variant="label" color={universe.focus}>
            {note}
          </Text>
        </View>
      )}
      {flash > 0.01 ? (
        <View pointerEvents="none" style={[styles.flash, { opacity: flash }]} testID="galaxy-flash" />
      ) : null}
      {card ? (
        <HoleCard
          name={fixture.name}
          question={fixture.question}
          onClose={() => setCard(false)}
          onFall={() => fall.begin(target)}
        />
      ) : null}
      {desktop && !card ? (
        <Text variant="label" color={universe.label2} style={styles.hints} testID="galaxy-hints">
          {momentOn
            ? 'Tap or Esc goes straight to the galaxy'
            : fallMoment?.step === 'inside'
              ? 'Drag, ← → ↑ ↓ or J L I K look round · Esc leaves overhead'
              : falling
                ? 'Tap or Enter goes ahead · Esc goes back'
                : turnable
                  ? 'Drag turns · ← → or J L turn · + − one stop · Esc back up'
                  : '+ − one stop · Esc back up'}
        </Text>
      ) : null}
      {params.readout && frame !== null ? (
        <Text variant="label" color={universe.label2} style={styles.readout} testID="galaxy-readout">
          {`${fall.moment?.step ?? target.stop} · every ${stats.interval.toFixed(1)} ms · draw ${stats.draw.toFixed(1)} ms · ${frame.drawn.calls} calls · ${frame.drawn.triangles} triangles · ${frame.drawn.points} points · ${frame.drawn.textures} textures`}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: universe.sky },
  header: { position: 'absolute', left: 16, right: 64, top: 0, gap: 4 },
  backPill: {
    alignSelf: 'flex-start',
    minHeight: 48,
    paddingHorizontal: 16,
    borderRadius: 999,
    justifyContent: 'center',
    backgroundColor: universe.paper,
    marginBottom: 8,
  },
  title: { fontSize: 30, lineHeight: 34 },
  note: { position: 'absolute', left: 16, right: 16, bottom: 120 },
  hints: { position: 'absolute', right: 20, bottom: 16 },
  readout: { position: 'absolute', left: 12, bottom: 12, right: 12 },
  flash: { ...StyleSheet.absoluteFill, backgroundColor: 'rgb(255,250,240)' },
});
