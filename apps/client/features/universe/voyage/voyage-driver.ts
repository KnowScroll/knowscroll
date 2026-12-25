/**
 * The camera of the Universe's trial look, after the design prototype (`Universe.dc.html`, Round 7.3): one camera that
 * moves along the ladder (ground, planet, star, the whole universe) and flies between stops, the planet you are at drawn
 * as one world, the person's ship drawn over it, and the names of the planet's regions as anchors. It drives the map's
 * existing scene (`SpaceCameraDriver`) and adds to it; it does not build a second one.
 *
 * It is made of parts, each in its own file, and this file puts them together each frame. What the camera does:
 * `driver-places.ts` (where places stand), `driver-flight.ts` (the flight under way and the stop at rest),
 * `driver-pinch.ts`, `driver-galaxy-moment.ts` and `driver-galaxy-fall.ts` (what holds the camera at a galaxy) and
 * `driver-effects.ts` (what the screen draws over a flight). What is drawn, once the camera is placed
 * (`driver-frame.ts`): `driver-universe.ts` (the web), `driver-groups.ts`, `driver-galaxy.ts`, `driver-motes.ts` and
 * `driver-birth.ts`. Under them are the pure parts (`voyage-chains.ts`, `flight.ts`), which way the camera looks and
 * where it stands (`voyage-view.ts`), the planet drawn as one world (`planet-close-up.ts`) and the ship
 * (`ship-layer.ts`). It and its parts are the only files of the voyage that import `three`: they are loaded on demand by
 * `voyage-loader.ts`, so the screen and the controller never reach them at runtime.
 */
import * as THREE from 'three';
import { lerp } from '../space/paint';
import type { BuiltSpace } from '../space/scene/build-scene';
import type { SpaceCameraDriver } from '../space/space-renderer';
import { createDriverBirth } from './driver-birth';
import { createDriverEffects } from './driver-effects';
import { createDriverFlight } from './driver-flight';
import type { DriverFrame } from './driver-frame';
import { createDriverGalaxy } from './driver-galaxy';
import { createDriverGalaxyFall } from './driver-galaxy-fall';
import { createDriverGalaxyMoment } from './driver-galaxy-moment';
import { createDriverGroups } from './driver-groups';
import { createDriverMotes } from './driver-motes';
import { createDriverPinch } from './driver-pinch';
import { createDriverPlaces, inGalaxyPlace } from './driver-places';
import { createDriverUniverse } from './driver-universe';
import { formerStarDistance } from './galaxy/galaxy-stops';
import { createPlanetCloseUp } from './planet-close-up';
import { createStarPlayScene } from './play/star-play-scene';
import { projectDisc } from './screen-projection';
import { createShipLayer } from './ship-layer';
import { createSkyBend } from './sky-bend';
import { createStandApart } from './stand-apart-scene';
import { createStarBoxes } from './star-boxes';
import { stepLights, type Lights } from './touch-light';
import { chainOf, focalOf, planetDistances, type ViewSize } from './voyage-chains';
import type { GlobeOnScreen, VoyageControl, VoyagePlanet } from './voyage-control';
import { fieldOfView, heldOffset, placeCamera, vec, viewDirection } from './voyage-view';

/** `value` held between 0 and 1. */
const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

/**
 * The camera of the trial look (see the top of this file), made for one screen's {@link VoyageControl}. It is attached to
 * each scene the renderer builds, poses the camera every frame, draws the person's ship over the scene after it, and
 * gives the regions of the planet's globe back as anchors. `dispose` removes the globe and frees what it holds.
 */
export function createVoyageDriver(control: VoyageControl): SpaceCameraDriver {
  /** Scene time of the last frame, for its length. */
  let lastT: number | null = null;
  /** The length of the last frame, for the screen's ship. */
  let lastDt = 0;
  // The parts that make three.js objects are made in this order: where all else is equal, three.js draws the older first.
  const closeUp = createPlanetCloseUp(control);
  const shipLayer = createShipLayer();
  const skyBend = createSkyBend();
  const standApart = createStandApart();
  const starBoxes = createStarBoxes();
  const wholeUniverse = createDriverUniverse(control);
  const groups = createDriverGroups(control);
  const starPlayScene = createStarPlayScene();
  const motes = createDriverMotes(control);
  const { bodyAt, galaxiesOf, placesOf } = createDriverPlaces(control, () => lastT ?? 0);
  const pinch = createDriverPinch(control);
  const flights = createDriverFlight(control, pinch);
  const effects = createDriverEffects(control);
  const moment = createDriverGalaxyMoment(control, galaxiesOf);
  const fall = createDriverGalaxyFall(control, galaxiesOf);
  const galaxy = createDriverGalaxy(control, moment, fall.turned);
  const birth = createDriverBirth(control);
  /** The scene the driver was last attached to, and the one whose globe program has been compiled. */
  let attachedTo: BuiltSpace | null = null;
  let compiledFor: BuiltSpace | null = null;
  /** The light each place a finger is on (or was a moment ago) has now (`touch-light.ts`). */
  const lights: Lights = new Map();
  /** How much the stars of a cluster were lit as they stand in the last frame: when it falls to 0 they are put back once. */
  let starsLitDrawn = 0;
  /** The last planet the screen gave: kept while a flight leaves it, so its globe does not drop to the painted body. */
  let lastPlanet: VoyagePlanet | null = null;
  /** The planet drawn as a world now: the screen's, or the one a flight is still leaving. */
  const worldPlanet = (): VoyagePlanet | null => {
    if (control.planet !== null) lastPlanet = control.planet;
    else if (flights.current()?.from.planetId !== lastPlanet?.planetId) lastPlanet = null;
    return control.planet ?? lastPlanet;
  };

  // Reused every frame: posing the camera makes no three.js vectors of its own.
  const direction = new THREE.Vector3();
  const cameraPosition = new THREE.Vector3();
  const planetPosition = new THREE.Vector3();
  const sunPoint = new THREE.Vector3();
  /** The sun of the star the camera is at, on screen as the camera was just posed; null anywhere but a star stop. */
  const sunOnScreen = (space: BuiltSpace, size: ViewSize): GlobeOnScreen | null => {
    const { stop, systemId } = control.target;
    // A star of a galaxy is drawn by the galaxy layer; the scene's sun of that system is not drawn.
    if (stop !== 'star' || systemId === null || galaxiesOf()?.has(systemId) === true) return null;
    const anchor = space.anchors.find((candidate) => candidate.kind === 'system' && candidate.id === systemId);
    if (anchor === undefined) return null;
    anchor.object.getWorldPosition(sunPoint);
    return projectDisc(sunPoint, anchor.radius, space.camera, size);
  };

  /**
   * The place a finger is on is lit softly, easing in and out; the scene is told each share every frame, so a scene built
   * again keeps it. `starsLit` is how much the stars of a cluster are lit as they stand.
   */
  const lightPlaces = (space: BuiltSpace, dt: number, starsLit: number) => {
    // A star or planet of a galaxy is the galaxy layer's own, so it is lit there.
    for (const id of stepLights(lights, control.lit ?? null, dt, control.reducedMotion)) {
      space.light(id, 0);
      galaxy.light(id, 0);
    }
    for (const [id, share] of lights) {
      space.light(id, share);
      galaxy.light(id, share);
    }
    // On a phone at a cluster's stop the stars stand out of their scenery: every star is lit a little, and a touch lights one more.
    if (starsLit > 0 || starsLitDrawn > 0)
      for (const id of space.places.ids) space.light(id, Math.max(starsLit, lights.get(id) ?? 0));
    starsLitDrawn = starsLit;
  };

  return {
    attach(space) {
      attachedTo = space;
      // The stage draws the rooms' stations itself, flat over the canvas (`station-layer.tsx`); the scene's own are not.
      space.showStations(false);
      closeUp.attach(space);
      skyBend.attach(space);
      wholeUniverse.attach(space);
      groups.attach(space);
      galaxy.attach(space);
      motes.attach(space);
    },
    drawScene(renderer, space, size) {
      const { stop, systemId, planetId } = control.target;
      // Inside the black hole something opaque covers the galaxy: its time and camera go on (`pose`), but nothing of it is drawn.
      if (fall.covered()) return;
      const extra = galaxy.draw(space, size);
      skyBend.draw(renderer, space, {
        extra,
        target: { stop, systemId, planetId },
        size,
        dt: lastDt,
        reducedMotion: control.reducedMotion,
        globe: closeUp.onScreen(),
        // A place held back for a birth bends nothing until it shows (`birth/`).
        ...(control.birth ? { shown: control.birth.shown } : {}),
      });
    },
    pose(t, space, size) {
      /** Since the last frame: a flight keeps to the clock, as it always has; easing steps at most 0.1 s. */
      const elapsed = lastT === null ? 0 : Math.max(0, t - lastT);
      const dt = Math.min(elapsed, 0.1);
      lastT = t;
      lastDt = dt;
      const places = placesOf(space);
      flights.begin(places, size);
      // The fall into a black hole holds the camera at the heart while it runs. When it lets go with the target as it was (Back
      // before the plunge) the camera flies back to the stop; when the target changed (the way out) `begin` made that flight.
      const wasHeld = fall.held();
      const hold = fall.now(t, flights.current() !== null);
      if (wasHeld && hold === null && flights.current() === null && !control.reducedMotion)
        flights.backToStop(places, size);
      pinch.follow(places, size, dt, flights.current() !== null);
      const target = chainOf(control.target, places, size);
      /** Where the flight under way left from, and that place's chain; both null at rest. */
      const leaving = flights.current()?.from ?? null;
      const from = leaving === null ? null : chainOf(leaving, places, size);
      const step = flights.step(target, from, elapsed, dt);
      const { q } = step;
      let { focus, distance } = step;
      const flight = flights.current();
      // The moment of promotion, where the camera rests at the galaxy's stop: its camera runs from the stop of the star the galaxy
      // was out to this one, where the person is; it is the moment's until the galaxy is there.
      const forming = moment.now(t, flight !== null);
      const momentCamera = forming !== null && !forming.done;
      if (momentCamera) {
        distance = Math.exp(
          lerp(Math.log(formerStarDistance(size)), Math.log(target.stopDistance), clamp01(forming.camera)),
        );
        focus = target.chain[0]!.point;
        pinch.letGo();
        if (moment.cut()) effects.cut();
      }
      if (hold !== null && control.galaxyFall !== null && control.galaxyFall !== undefined) {
        distance = hold.distance;
        focus = target.chain[0]!.point;
        pinch.letGo();
        fall.turn(control.galaxyFall.systemId, hold, !wasHeld);
      }
      flights.standsAt(target.ids, focus, distance);
      effects.rush(distance, dt, flight !== null || momentCamera);
      effects.veil(leaving, q, flight !== null);

      // The planet and star the camera is at, or the ones a flight still under way is leaving.
      const planetId = control.target.planetId ?? flight?.from.planetId ?? null;
      const systemId = control.target.systemId ?? flight?.from.systemId ?? null;
      // A topic of a galaxy is one of its stars, drawn by the galaxy layer: it has no globe, and the scene's planet of that
      // topic is not drawn.
      const planetOf = control.target.planetId === null ? flight?.from.systemId : control.target.systemId;
      const galaxies = galaxiesOf();
      const inGalaxy = planetOf !== undefined && planetOf !== null && galaxies?.has(planetOf) === true;
      const planet = planetId === null || inGalaxy ? undefined : bodyAt(space, planetId, planetPosition);
      const sun = systemId === null ? undefined : space.script.sun(systemId);
      // The chain that holds the planet: the one flown to or, flying out of a planet, the one being left.
      const planetChain =
        target.planetRadius !== null ? target.chain : from !== null && from.planetRadius !== null ? from.chain : null;
      viewDirection(
        { stop: control.target.stop, turnX: control.turn.x, planet: planet?.position, sun, planetChain, distance },
        direction,
      );
      // Falling from a planet to its ground the lens lengthens, so the land is seen nearly from above.
      const groundDistance = planet === undefined ? null : planetDistances(planet.radius, size).ground;
      const fov = fieldOfView(planetChain, groundDistance, distance);
      const focal = focalOf(size, fov);
      const lift = flights.liftGlobe(size, inGalaxy, dt);
      const camera = placeCamera(
        {
          focus,
          direction,
          distance,
          lean: control.lean,
          held:
            (momentCamera
              ? heldOffset('star', 'galaxy', forming.camera, size.height)
              : heldOffset(leaving?.stop ?? null, control.target.stop, q, size.height)) + lift,
          fov,
          focal,
        },
        cameraPosition,
      );
      const frame: DriverFrame = { space, size, t, dt, places, galaxies, flight, cameraPosition, distance, focal };
      const seen = wholeUniverse.see(frame, leaving);

      // The globe: drawn over the painted planet once it is big enough to read, nearer the ground lit less and less.
      const world = planet === undefined ? null : worldPlanet();
      if (planet !== undefined && world?.planetId === planetId)
        closeUp.show(space, { t, dt, world, planet, sun, cameraPosition, focal, size });
      else closeUp.hide(space);
      // The person's own ship is drawn over the scene; the scene's parked rocket stays out of the way.
      space.script.shipScale(0);

      // A star or anything below it shows its own system alone once the camera has nearly arrived, and keeps it alone
      // for the first part of a flight away, so the other systems come in as the camera climbs and not at once. A
      // pinch out from a star keeps it alone too, as the prototype's does: the other stars come with the flight it asks
      // for. (They once came in at a fixed zoom, and a finger shaking about that zoom made the sky flicker.)
      // In a galaxy the cluster's other stars are drawn, stepped back (`driver-galaxy.ts`), as the owner kept them (#935).
      const keptAlone =
        leaving !== null && leaving.stop !== 'universe' && !inGalaxyPlace(galaxies, leaving) && q < 0.4
          ? leaving.systemId
          : null;
      const alone = inGalaxyPlace(galaxies, control.target)
        ? null
        : control.target.stop !== 'universe' && q > 0.6
          ? control.target.systemId
          : keptAlone;
      space.showOnly(alone);
      const bodies = seen.look === null ? 1 : seen.look.bodies;
      wholeUniverse.drawBodies(space, bodies);
      galaxy.pose(frame, bodies, forming);
      wholeUniverse.drawWeb(frame, seen);
      const starsLit = groups.draw(frame, seen.webRest);
      birth.grow(space);
      // Stations and forming dust stand clear of the suns and of each other, in the frame the camera is posed for. Past
      // the rim, as the friends' field comes in, they ease back to where they were built: pushed apart there, a cloud
      // would leave your universe's bubble.
      const pastRim = wholeUniverse.pastRim();
      // A sun a finger drags, and the planets trailing it (`play/`): moved before the stations stand clear of them.
      if (control.starPlay !== null && control.starPlay !== undefined) space.setCamera(camera);
      starPlayScene.apply(space, size, control.starPlay ?? null);
      standApart.apply(space, camera, size, 1 - pastRim);
      lightPlaces(space, dt, starsLit);
      motes.show(frame, flights.key());
      // The stars of the sky are wrapped round the camera and streak as it moves fast: each frame they are told where it is.
      starBoxes.drive(space, {
        camera: vec(cameraPosition),
        focus,
        distance,
        flying: flight !== null || momentCamera || hold?.flying === true,
        dt: moment.cut() ? 0 : dt,
        size,
        reducedMotion: control.reducedMotion,
        universe: control.universeFocus,
      });
      return camera;
    },
    render(renderer, size) {
      if (attachedTo !== null && compiledFor !== attachedTo) {
        compiledFor = attachedTo;
        closeUp.compile(renderer, attachedTo);
        wholeUniverse.compile(renderer, attachedTo);
        groups.compile(renderer, attachedTo);
        galaxy.compile(renderer, attachedTo);
        motes.compile(renderer, attachedTo);
      }
      if (attachedTo !== null) galaxy.compileFormer(renderer, attachedTo);
      fall.copyFrame(renderer);
      const programs = renderer.info.programs?.length ?? 0;
      const flight = flights.current();
      const universe = attachedTo === null ? null : wholeUniverse.onScreen(attachedTo, size);
      const space = attachedTo;
      const groupsSeen = space === null ? null : groups.onScreen(space, size, flight);
      if (space !== null) birth.placeCore(space, size);
      const heart = control.target.stop === 'galaxy' ? galaxy.heart(control.target.systemId) : null;
      control.galaxyFall?.drawn(lastT ?? 0, heart);
      const ship =
        control.afterFrame?.({
          dt: lastDt,
          flying: flight !== null,
          falling: flight?.fall === true,
          globe: closeUp.onScreen(),
          sun: space === null ? null : sunOnScreen(space, size),
          universe,
          groups: groupsSeen,
          heart,
          size,
          programs,
          thrust: effects.thrust(),
          entry: effects.entry(),
          ...(space === null ? {} : { regionAt: (x, y) => closeUp.regionAt(space, size, worldPlanet(), x, y) }),
        }) ?? null;
      // Too faint to see: the same threshold as `HIDDEN_ALPHA` in `ship-layer.ts`, which the layer also checks.
      if (ship === null || ship.alpha <= 0.02) return;
      // The ship sits over the scene in screen space, so it is drawn last on top of what is there.
      shipLayer.resize(size.width, size.height);
      shipLayer.draw(ship, lastT ?? 0);
      const autoClear = renderer.autoClear;
      renderer.autoClear = false;
      try {
        renderer.clearDepth();
        renderer.render(shipLayer.scene, shipLayer.camera);
      } finally {
        renderer.autoClear = autoClear;
      }
    },
    anchors: (space, size) => [...closeUp.anchors(space, size, worldPlanet()), ...galaxy.anchors()],
    dispose() {
      closeUp.dispose();
      shipLayer.dispose();
      skyBend.dispose();
      wholeUniverse.dispose();
      groups.dispose();
      motes.dispose();
      galaxy.dispose();
    },
  };
}
