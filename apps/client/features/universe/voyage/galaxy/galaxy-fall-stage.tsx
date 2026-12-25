import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { Vec3 } from '../../space/camera-rig';
import type { FallHold, GalaxyFallRun, HeartOnScreen } from '../voyage-control';
import type { GalaxyFallDoor } from './galaxy-fall-door';
import { type HolePaint } from './fall-paint';
import { HEART, momentAt, type FallStep } from './fall-run';
import { GalaxyFallLayer, type FallGalaxy } from './galaxy-fall-layer';
import type { GalaxyWorldData } from './galaxy-data';
import { FIRST_LOOK } from './inside-field';
import { galaxyDistances, SCALE_A, type GalaxyPlaces } from './galaxy-stops';
import { useGalaxyFall, type FallExit } from './use-galaxy-fall';

/** The steps in which something opaque covers the galaxy, so the driver draws none of it. */
const COVERING: ReadonlySet<FallStep> = new Set(['plunge', 'inside', 'jet']);
/** The steps whose smear wants the frame the galaxy was just drawn in. */
const SMEARING: ReadonlySet<FallStep> = new Set(['in', 'dive']);
/** The white flash as you come out of the jet fades by 0.03 to the power of the seconds: gone in about 1.3, so nothing is drawn after this. */
const FLASH_SECONDS = 1.5;
const ORIGIN: Vec3 = [0, 0, 0];

/** What the last frame the driver drew told: when (scene time), and where the hole stood. */
interface Told {
  readonly t: number;
  readonly hole: HolePaint | null;
}

/** The hole as the layer paints it, from where the driver says it stood: null where it was not drawn. */
function holeOf(heart: HeartOnScreen | null): HolePaint | null {
  return heart === null || !heart.visible
    ? null
    : {
        x: heart.x,
        y: heart.y,
        radius: heart.radiusPx,
        axisX: heart.disc.axisX,
        axisY: heart.disc.axisY,
        axisLength: heart.disc.axisLength,
      };
}

/**
 * The fall into the black hole of the galaxy the camera is at the heart of (#983), in the person's own Universe. Mounted by the
 * voyage stage only on their own Universe in the new look, on the web, where the door (`galaxy-fall-door.ts`) is given.
 *
 * The black hole's card says "Fall in" through the door; this begins the fall (`useGalaxyFall`, with the gallery's own run, steps,
 * marks, shader and inside) as soon as the camera rests at the heart. While it runs the driver holds the camera
 * (`VoyageControl.galaxyFall`: the edge, the pull and the dive's distance, the galaxy's turn, whether the galaxy is covered or
 * wanted for the smear) and the stage takes no touch and no key of its own; the layer over the sky is the fall's. The way out
 * leaves the heart, and the stage's own flight takes the camera on from where the dive left it, to the galaxy; Back before the
 * plunge leaves it at the hole stop, and the camera flies back there.
 *
 * It begins nothing while the screen is not in front, an overlay or a map covers the sky, or the moment a star becomes a galaxy
 * is up, and one that runs when the screen is covered, or the person is no longer at the heart, is cut short at the hole stop.
 * Under reduced motion there is no fall to watch: it is one still frame inside, and leaving is a cut.
 *
 * The real data gives the hole and the stars no question yet (they are the catalogue's, #976, and have no client read), so the
 * inside shows none and the header names the hole.
 */
export function GalaxyFallStage({
  door,
  at,
  resting,
  blocked,
  momentUp,
  worlds,
  size,
  desktop,
  reducedMotion,
  lift,
  onFocusBack,
  onRun,
  onLeaveHeart,
}: {
  readonly door: GalaxyFallDoor;
  /** The galaxy (system id) whose heart the camera is at, or null: not at a black hole. */
  readonly at: string | null;
  /** The camera is not in a flight. */
  readonly resting: boolean;
  /** The screen is not in front, or an overlay or a map covers the sky. */
  readonly blocked: boolean;
  /** The moment a star becomes a galaxy is up: the two never run at once. */
  readonly momentUp: boolean;
  /** The galaxies as drawn. */
  readonly worlds: readonly GalaxyWorldData[];
  readonly size: { readonly width: number; readonly height: number };
  readonly desktop: boolean;
  readonly reducedMotion: boolean;
  /** How far the screen's own bottom chrome (the tab bar) takes from the stage's bottom: the fall's buttons stand above it. */
  readonly lift: number;
  /** Gives the keyboard back to the stage when the fall's layer, which had it, goes by the way out (the keys are heard only from inside the screen). */
  readonly onFocusBack: () => void;
  /** Hands the driver the fall as the layer is there, and null as it goes (`VoyageController.setGalaxyFall`). */
  readonly onRun: (run: GalaxyFallRun | null) => void;
  /** The way out: the person leaves the heart for the galaxy (`OuterStop.leaveHeart`). */
  readonly onLeaveHeart: () => void;
}) {
  const found = at === null ? undefined : worlds.find((each) => each.systemId === at);
  // The galaxy it plays in is kept for as long as it plays, though the stage's list of galaxies is made again meanwhile.
  const [kept, setKept] = useState<GalaxyWorldData | null>(null);
  if (found !== undefined && kept !== found) setKept(found);
  const world = found ?? kept ?? undefined;
  const distances = useMemo(() => galaxyDistances(SCALE_A, size), [size]);
  const places = useMemo<GalaxyPlaces | null>(
    () =>
      world === undefined
        ? null
        : { cluster: ORIGIN, galaxy: [world.subject.centre.x, 0, world.subject.centre.z], stars: [], planets: [] },
    [world],
  );
  const galaxy = useMemo<FallGalaxy | null>(
    () =>
      world === undefined
        ? null
        : {
            name: world.subject.name,
            question: null,
            shape: world.subject.shape,
            stars: world.subject.stars.map((star) => ({ id: star.id, name: star.name, question: null })),
          },
    [world],
  );

  const [told, setTold] = useState<Told | null>(null);
  const [smearFrom, setSmearFrom] = useState<HTMLCanvasElement | null>(null);
  const lastT = useRef<number | null>(null);
  const lastAtMs = useRef<number | null>(null);
  const lastHeart = useRef<HeartOnScreen | null>(null);
  /** The scene time the screen was last handed (`told`), so the flash is drawn once more past its end, as nothing. */
  const toldAt = useRef<number | null>(null);
  const pending = useRef(false);
  const snapshot = useRef<HTMLCanvasElement | null>(null);
  /** Frees the smear's 2D canvas (its backing store is as big as the Universe's own canvas). */
  const freeSnapshot = useCallback((): void => {
    const copy = snapshot.current;
    if (copy === null) return;
    copy.width = 0;
    copy.height = 0;
    snapshot.current = null;
    setSmearFrom(null);
  }, []);

  const fall = useGalaxyFall({
    fixed: null,
    firstLook: FIRST_LOOK,
    mode: 'auto',
    motion: !reducedMotion,
    distances,
    placesAt: () => places ?? { cluster: ORIGIN, galaxy: ORIGIN, stars: [], planets: [] },
    // The camera is the driver's, and rests at the hole stop; what the fall holds from there is `fallCamera`'s.
    camera: () =>
      lastT.current === null || places === null
        ? null
        : { t: lastT.current, focus: places.galaxy, distance: distances.heart },
    t: told?.t ?? null,
    // The way in is the stage's flight to the heart, taken before "Fall in" is pressed; the way out is always the quick one.
    seen: () => true,
    onBegin: () => {
      pending.current = false;
    },
    // Out through the jet: the person leaves the heart and the stage's own flight carries the camera to the galaxy. Back before the
    // plunge stays at the hole stop (the driver flies the camera back there).
    onExit: (exit: FallExit) => {
      // The smear's canvas is of this fall: freed with it.
      freeSnapshot();
      if (exit.to.stop === 'galaxy') {
        onLeaveHeart();
        // The layer that had the keyboard is going: the keys must still be heard, so the stage takes it back.
        onFocusBack();
      }
    },
  });
  const { run: fallRun } = fall;

  // What the driver and the door ask of the fall at each moment, answered from the latest render (a frame never renders the stage).
  const latest = useRef({ fall, at, resting, blocked, momentUp, reducedMotion, galaxy, flashSince: fall.flashSince });
  useEffect(() => {
    latest.current = { fall, at, resting, blocked, momentUp, reducedMotion, galaxy, flashSince: fall.flashSince };
  });

  /** Begins now (the camera rests at the heart and a frame has been drawn there). */
  const start = useCallback((): void => {
    const { fall: current } = latest.current;
    current.begin(HEART);
    if (lastT.current !== null) {
      toldAt.current = lastT.current;
      setTold({ t: lastT.current, hole: holeOf(lastHeart.current) });
    }
  }, []);

  const press = useCallback((): void => {
    const now = latest.current;
    // Not at a heart, covered, or a moment up: a press that cannot begin is not kept, so it never begins later by itself.
    if (now.at === null || now.fall.run !== null || now.blocked || now.momentUp) return;
    // Under reduced motion no flight is flown, so the camera is always at rest.
    if ((now.resting || now.reducedMotion) && lastT.current !== null && lastHeart.current !== null) start();
    else pending.current = true;
  }, [start]);

  const back = useCallback((): boolean => latest.current.fall.back(), []);

  const control = useMemo<GalaxyFallRun | null>(() => {
    if (world === undefined) return null;
    const hold = (t: number): FallHold | null => {
      const now = latest.current;
      const current = now.fall.run;
      if (current === null || places === null) return null;
      const held = now.fall.cameraAt(t, places);
      if (held === null) return null;
      const { step } = momentAt(current, t);
      return {
        distance: held.camera.distance,
        turn: held.turn,
        flying: held.camera.flying,
        covered: COVERING.has(step),
        snapshot: SMEARING.has(step),
      };
    };
    return {
      systemId: world.systemId,
      at: hold,
      drawn: (t, heart) => {
        const now = latest.current;
        const atMs = performance.now();
        const gap = lastAtMs.current === null ? null : atMs - lastAtMs.current;
        lastAtMs.current = atMs;
        lastT.current = t;
        lastHeart.current = heart;
        if (now.fall.run === null) {
          // "Fall in" was pressed while the camera was still flying to the heart: it begins as it arrives.
          if (pending.current && now.resting && heart !== null && heart.visible && !now.blocked && !now.momentUp) {
            pending.current = false;
            start();
          } else if (now.flashSince !== null && (toldAt.current ?? t) - now.flashSince < FLASH_SECONDS) {
            toldAt.current = t;
            setTold({ t, hole: holeOf(heart) });
          }
          return;
        }
        now.fall.tick(t);
        if (gap !== null) now.fall.noteGap(gap);
        toldAt.current = t;
        setTold({ t, hole: holeOf(heart) });
      },
      snapshot: (canvas) => {
        let copy = snapshot.current;
        if (copy === null) {
          copy = document.createElement('canvas');
          snapshot.current = copy;
          setSmearFrom(copy);
        }
        if (copy.width !== canvas.width || copy.height !== canvas.height) {
          copy.width = canvas.width;
          copy.height = canvas.height;
        }
        copy.getContext('2d')?.drawImage(canvas, 0, 0);
      },
      key: (name) => latest.current.fall.key(name),
      live: () => latest.current.fall.run !== null,
    };
  }, [world, places, start]);
  useEffect(() => {
    onRun(control);
    return () => onRun(null);
  }, [control, onRun]);

  // The stage going frees the smear's canvas too.
  useEffect(
    () => () => {
      const copy = snapshot.current;
      if (copy === null) return;
      copy.width = 0;
      copy.height = 0;
      snapshot.current = null;
    },
    [],
  );

  // The door: the card's "Fall in" and Back and Escape reach the fall here, and the surface is told whether one runs.
  useEffect(() => {
    door.answer({ begin: press, back });
    return () => door.answer(null);
  }, [door, press, back]);
  const running = fallRun !== null;
  const words = galaxy === null ? null : fall.wordsFor(galaxy);
  const wordsTitle = words?.title ?? null;
  const wordsLine = words?.line ?? null;
  const wordsBack = words?.back ?? null;
  useEffect(() => {
    door.tell({
      running,
      words:
        wordsTitle === null || wordsLine === null || wordsBack === null
          ? null
          : { title: wordsTitle, line: wordsLine, back: wordsBack },
    });
  }, [door, running, wordsTitle, wordsLine, wordsBack]);

  // Not at a heart any more (a key or the rail went elsewhere), or the screen was covered: one that was waiting is forgotten, one that
  // runs is cut short where it stands.
  const { abandon } = fall;
  const away = at === null || blocked || momentUp;
  useEffect(() => {
    if (!away) return;
    pending.current = false;
    if (running) abandon();
  }, [away, running, abandon]);

  const flash = fall.flashSince === null || told === null ? 0 : Math.pow(0.03, Math.max(0, told.t - fall.flashSince));
  return (
    <>
      {fallRun === null || told === null || galaxy === null ? null : (
        <GalaxyFallLayer
          run={fallRun}
          t={told.t}
          size={size}
          desktop={desktop}
          motion={!reducedMotion}
          galaxy={galaxy}
          hole={told.hole}
          look={fall.look}
          onDragStart={fall.startDrag}
          onDrag={fall.drag}
          smearFrom={smearFrom}
          smear
          flat={fall.flat}
          onSkip={fall.skip}
          onLeave={fall.leave}
          onShaderFailure={fall.onShaderFailure}
          lift={lift}
        />
      )}
      {flash > 0.01 ? (
        <View pointerEvents="none" style={[styles.flash, { opacity: flash }]} testID="galaxy-flash" />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  flash: { ...StyleSheet.absoluteFill, backgroundColor: 'rgb(255,250,240)' },
});
