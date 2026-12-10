import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Platform, Pressable, ScrollView, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { universe } from '@knowscroll/design-tokens';
import { Text, useDisplay } from '@knowscroll/ui';
import { useDocumentTitle } from '../../platform/document-title';
import type { Vec3 } from '../universe/space/camera-rig';
import { lerp } from '../universe/space/paint';
import type { SpaceFailure } from '../universe/space/space-surface';
import { flightAt, planFlight, type FlightPlan } from '../universe/voyage/flight';
import type { GalaxyAnchor, GalaxyFrame, GalaxyWorld } from '../universe/voyage/galaxy/galaxy-renderer';
import { placeNames, type NameToPlace } from '../universe/voyage/galaxy/galaxy-names';
import { GALAXY_TURN_PER_POINT, GALAXY_TURN_RATE, starSlot } from '../universe/voyage/galaxy/galaxy-shape';
import { GalaxyStage, type GalaxyStageDraw } from '../universe/voyage/galaxy/galaxy-stage';
import {
  distanceOf,
  galaxyChain,
  galaxyDistances,
  leanFor,
  peakOf,
  placeOnGalaxy,
  sameTarget,
  SCALE_A,
  SCALE_B,
  stepIn,
  stepOut,
  type GalaxyDistances,
  type GalaxyPlaces,
  type GalaxyStop,
  type GalaxyTarget,
} from '../universe/voyage/galaxy/galaxy-stops';
import { STOPS, type Stop } from '../universe/voyage/ladder';
import { LevelRail } from '../universe/voyage/level-rail';
import { railOf } from '../universe/voyage/rail-stops';
import { sampleGalaxy, type GalaxyFixture } from './galaxy-gallery-fixtures';
import { readGalaxyParams } from './galaxy-gallery-params';

/** A key press turns the galaxy this far (a 20-point drag). */
const KEY_TURN = 20 * GALAXY_TURN_PER_POINT;
/** Named buttons are at least this big, layout points. */
const TARGET = 48;
const DESKTOP_FROM = 1024;

interface Flight {
  readonly plan: FlightPlan;
  readonly from: GalaxyTarget;
  readonly to: GalaxyTarget;
  readonly startedAt: number;
}

/** A flight from `from` to `to`, leaving now from where the camera is. */
function flightTo(
  from: GalaxyTarget,
  to: GalaxyTarget,
  now: { readonly t: number; readonly focus: Vec3; readonly distance: number },
  places: GalaxyPlaces,
  distances: GalaxyDistances,
): Flight {
  return {
    plan: planFlight({
      fromDistance: now.distance,
      toDistance: distanceOf(to, distances),
      peakDistance: peakOf(from, to, distances),
      launchFocus: now.focus,
      fromChain: galaxyChain(from, places, distances),
      toChain: galaxyChain(to, places, distances),
      touchesGround: false,
    }),
    from,
    to,
    startedAt: now.t,
  };
}

/** The ladder's stop a galaxy stop is on, for the rail and what it names. */
const ladderStop = (stop: GalaxyStop): Stop => (stop === 'cluster' ? 'cluster' : stop === 'star' ? 'star' : 'galaxy');

/** The words at a stop (the prototype's `sync()`, map section 1.2). */
function wordsAt(target: GalaxyTarget, fixture: GalaxyFixture) {
  const star = target.star === null ? undefined : fixture.stars[target.star];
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
  }
}

const destinationName = (target: GalaxyTarget, fixture: GalaxyFixture): string =>
  target.stop === 'star' ? (fixture.stars[target.star ?? 0]?.name ?? '') : wordsAt(target, fixture).title;

/**
 * `?scene=galaxy` of the developer space gallery (#928, session 1): a galaxy and its black hole from outside, over
 * labelled sample data, for the owner's "keep" before any universe has one. Machine learning has outgrown one star: its
 * four topics are stars on its arms, round a black hole, in a cluster with three ordinary stars.
 *
 * Tap a star to fly there (a flight between two stars climbs to the galaxy and falls back); tap the black hole for its
 * card, which flies close to it; tap the galaxy's name from its cluster to go in. Drag, or the arrow keys or J and L,
 * turn the galaxy; `+` and `-` move a stop; Escape and the Back pill go back up. Reduced motion draws one still frame per
 * input and cuts every flight.
 *
 * `stop`, `star`, `scale=b` (the prototype's ratio, for comparison), `t` (a still at that time), `turn`, `card=1`,
 * `gl=0` (the plain list), `readout=1` (the frame numbers).
 */
export function GalaxyGalleryPage() {
  const raw = useLocalSearchParams<Record<string, string>>();
  const params = readGalaxyParams(raw);
  const fixture = useMemo(() => sampleGalaxy(), []);
  useDocumentTitle(`${fixture.name} · KnowScroll`);
  const { reducedMotion } = useDisplay();
  const motion = !reducedMotion;
  const scale = params.scale === 'b' ? SCALE_B : SCALE_A;
  const world: GalaxyWorld = useMemo(() => ({ ...fixture, scale }), [fixture, scale]);

  const [size, setSize] = useState({ width: 390, height: 844 });
  const onLayout = (event: LayoutChangeEvent): void => {
    const { width, height } = event.nativeEvent.layout;
    if (width > 0 && height > 0) setSize({ width, height });
  };
  const desktop = size.width >= DESKTOP_FROM;
  const distances = useMemo(() => galaxyDistances(scale, size), [scale, size]);

  const startStar = Math.max(
    0,
    fixture.stars.findIndex((star) => star.name === params.star),
  );
  const [target, setTarget] = useState<GalaxyTarget>({
    stop: params.stop,
    star: params.stop === 'star' ? startStar : null,
  });
  const [liveFlight, setFlight] = useState<Flight | null>(null);
  const [turnByHand, setTurnByHand] = useState(params.turn);
  /** The turn of a drag still under the finger, added to `turnByHand` when it lifts. */
  const [dragTurn, setDragTurn] = useState(0);
  const [card, setCard] = useState(params.card);
  const [note, setNote] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [frame, setFrame] = useState<GalaxyStageDraw | null>(null);
  const [stats, setStats] = useState({ interval: 0, draw: 0 });
  /** The camera as last drawn, so a flight leaves from where it really is. */
  const camera = useRef<{ t: number; focus: Vec3; distance: number } | null>(null);

  const playing = motion && params.t === null && params.flight === null && params.gl;
  const stillT = params.t ?? 4;

  const turnAt = useCallback(
    (t: number) => fixture.shape.phase + turnByHand + dragTurn + (motion ? GALAXY_TURN_RATE * t : 0),
    [fixture, turnByHand, dragTurn, motion],
  );
  const placesAt = useCallback(
    (t: number): GalaxyPlaces => {
      const centre: Vec3 = [fixture.centre.x, 0, fixture.centre.z];
      const pose = { centre, radius: scale.radius, lean: leanFor(fixture.shape.tilt), turn: turnAt(t) };
      return {
        cluster: [0, 0, 0],
        galaxy: centre,
        stars: fixture.stars.map((_, ordinal) => placeOnGalaxy(starSlot(ordinal, fixture.shape), pose)),
      };
    },
    [fixture, scale, turnAt],
  );

  // A still part way through a flight (`from` and `q`): the flight as it would have left its stop.
  const stillFlight = useMemo((): Flight | null => {
    if (params.flight === null) return null;
    const from: GalaxyTarget = {
      stop: params.flight.from,
      star:
        params.flight.from === 'star'
          ? Math.max(
              0,
              fixture.stars.findIndex((s) => s.name === params.flight?.star),
            )
          : null,
    };
    const places = placesAt(stillT);
    const launch = galaxyChain(from, places, distances)[0]!;
    const flown = flightTo(
      from,
      target,
      { t: stillT, focus: launch.point, distance: launch.distance },
      places,
      distances,
    );
    return { ...flown, startedAt: stillT - params.flight.q * flown.plan.seconds };
  }, [params.flight, fixture, placesAt, stillT, distances, target]);
  const flight = stillFlight ?? liveFlight;

  const frameAt = useCallback(
    (t: number): GalaxyFrame => {
      const places = placesAt(t);
      let focus: Vec3;
      let distance: number;
      let heldAt = STOPS[ladderStop(target.stop)].heldAt;
      if (flight !== null) {
        const now = flightAt(
          flight.plan,
          Math.max(0, t - flight.startedAt),
          galaxyChain(flight.from, places, distances),
          galaxyChain(flight.to, places, distances),
        );
        focus = now.focus;
        distance = now.distance;
        heldAt = lerp(STOPS[ladderStop(flight.from.stop)].heldAt, heldAt, now.q);
      } else {
        const link = galaxyChain(target, places, distances)[0]!;
        focus = link.point;
        distance = link.distance;
      }
      camera.current = { t, focus, distance };
      return { t, motion, focus, distance, heldAt, turn: turnAt(t), distances };
    },
    [placesAt, target, flight, distances, motion, turnAt],
  );

  const lastDrawAt = useRef<number | null>(null);
  const onDrawn = useCallback(
    (draw: GalaxyStageDraw) => {
      setFrame(draw);
      const previous = lastDrawAt.current;
      lastDrawAt.current = draw.atMs;
      setStats((now) => ({
        interval: previous === null ? now.interval : lerp(now.interval, draw.atMs - previous, 0.1),
        draw: lerp(now.draw, draw.drawMs, 0.1),
      }));
      if (flight !== null && draw.t - flight.startedAt >= flight.plan.seconds) setFlight(null);
    },
    [flight],
  );

  /** Goes to `to`: a flight from where the camera is, or a cut under reduced motion. */
  const go = useCallback(
    (to: GalaxyTarget) => {
      setNote(null);
      if (sameTarget(to, target) && flight === null) return;
      const from = flight?.to ?? target;
      setTarget(to);
      setCard(false);
      const now = camera.current;
      if (!motion || now === null) {
        setFlight(null);
        return;
      }
      setFlight(flightTo(from, to, now, placesAt(now.t), distances));
    },
    [target, flight, motion, placesAt, distances],
  );

  const back = useCallback(() => {
    if (card) {
      setCard(false);
      return;
    }
    const up = stepOut(target);
    if (up !== null) go(up);
  }, [card, target, go]);

  const anchors = useMemo(() => frame?.drawn.anchors ?? [], [frame]);
  const nearestStar = useCallback((): number => {
    let best = 0;
    let bestMiss = Infinity;
    anchors.forEach((anchor) => {
      if (anchor.kind !== 'star') return;
      const miss = Math.hypot(anchor.x - size.width / 2, anchor.y - size.height / 2);
      const ordinal = fixture.stars.findIndex((star) => star.id === anchor.id);
      if (miss < bestMiss && ordinal >= 0) {
        best = ordinal;
        bestMiss = miss;
      }
    });
    return best;
  }, [anchors, size, fixture]);

  const turnable = target.stop === 'galaxy' || target.stop === 'heart';
  const turn = useCallback((by: number) => setTurnByHand((now) => now + by), []);

  // The keys: every gesture has one (the owner's rule wins over the prototype, whose arrows do nothing on a galaxy).
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const key = event.key;
      if (key === 'Escape') back();
      else if (key === '+' || key === '=') {
        const next = stepIn(target, nearestStar());
        if (next !== null) go(next);
      } else if (key === '-' || key === '_') {
        const next = stepOut(target);
        if (next !== null) go(next);
      } else if (turnable && (key === 'ArrowLeft' || key === 'j' || key === 'J')) turn(-KEY_TURN);
      else if (turnable && (key === 'ArrowRight' || key === 'l' || key === 'L')) turn(KEY_TURN);
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [back, go, target, nearestStar, turnable, turn]);

  // One finger turns the galaxy (the prototype's `ph += dx * 0.006`); elsewhere a drag does nothing here.
  const responder = useMemo(() => {
    const lift = (dx: number): void => {
      turn(dx * GALAXY_TURN_PER_POINT);
      setDragTurn(0);
    };
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_event, gesture) => turnable && Math.abs(gesture.dx) > 6,
      onPanResponderMove: (_event, gesture) => setDragTurn(gesture.dx * GALAXY_TURN_PER_POINT),
      onPanResponderRelease: (_event, gesture) => lift(gesture.dx),
      onPanResponderTerminate: (_event, gesture) => lift(gesture.dx),
    });
  }, [turnable, turn]);

  const words = wordsAt(flight?.to ?? target, fixture);
  const rail = railOf(ladderStop(target.stop), {
    otherUniverses: false,
    ground: false,
    groups: true,
    galaxy: true,
  }).filter((stop) => stop.stop !== 'supercluster');
  const onRail = (stop: Stop): void => {
    if (stop === 'cluster') go({ stop: 'cluster', star: null });
    else if (stop === 'galaxy') go({ stop: 'galaxy', star: null });
  };
  const redraw = `${target.stop}|${target.star ?? ''}|${(turnByHand + dragTurn).toFixed(4)}|${size.width}x${size.height}|${card ? 1 : 0}`;

  if (!params.gl || failure !== null) return <PlainGalaxy fixture={fixture} failure={failure} />;

  const shown = anchors.filter((anchor) => buttonShown(anchor, target, flight !== null));

  return (
    <View testID="galaxy-page" style={styles.page} onLayout={onLayout}>
      <View style={StyleSheet.absoluteFill} {...responder.panHandlers}>
        <GalaxyStage
          world={world}
          frameAt={frameAt}
          playing={playing}
          stillT={stillT}
          redraw={redraw}
          onDrawn={onDrawn}
          onFailure={(reason: SpaceFailure, detail?: string) => setFailure(detail ? `${reason}: ${detail}` : reason)}
        />
      </View>
      {shown.map((anchor) => (
        <PlaceButton
          key={anchor.id}
          anchor={anchor}
          onPress={() => {
            if (anchor.kind === 'galaxy') go({ stop: 'galaxy', star: null });
            else if (anchor.kind === 'heart') {
              go({ stop: 'heart', star: null });
              setCard(true);
            } else if (anchor.kind === 'star')
              go({ stop: 'star', star: fixture.stars.findIndex((star) => star.id === anchor.id) });
            else setNote(`${anchor.name} is an ordinary star of ${fixture.clusterName}.`);
          }}
        />
      ))}
      <WrittenNames anchors={shown} />
      <View style={[styles.header, { paddingTop: desktop ? 20 : 54 }]} pointerEvents="box-none">
        {words.back === null ? null : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Back to ${words.back}`}
            onPress={back}
            style={styles.backPill}
            testID="galaxy-back"
          >
            <Text variant="uiS" color={universe.ink}>
              {`‹ ${words.back}`}
            </Text>
          </Pressable>
        )}
        <Text variant="heading" color={universe.label} style={styles.title} heading={1}>
          {words.title}
        </Text>
        <Text variant="label" color={universe.label2}>
          {words.line}
        </Text>
        {flight === null ? null : (
          <Text variant="label" color={universe.focus} testID="galaxy-flight">
            {`→ ${destinationName(flight.to, fixture)} · tap to skip`}
          </Text>
        )}
      </View>
      <LevelRail stops={rail} height={size.height} desktop={desktop} onGo={onRail} />
      {flight === null ? null : (
        // A tap during a flight skips it: the camera is there at once.
        <Pressable
          accessibilityLabel="Skip the flight"
          style={StyleSheet.absoluteFill}
          onPress={() => setFlight(null)}
          testID="galaxy-skip"
        />
      )}
      {note === null ? null : (
        <View style={styles.note} accessibilityLiveRegion="polite">
          <Text variant="label" color={universe.focus}>
            {note}
          </Text>
        </View>
      )}
      {card ? <HoleCard fixture={fixture} onClose={() => setCard(false)} /> : null}
      {desktop && !card ? (
        <Text variant="label" color={universe.label2} style={styles.hints} testID="galaxy-hints">
          {turnable ? 'Drag turns · ← → or J L turn · + − one stop · Esc back up' : '+ − one stop · Esc back up'}
        </Text>
      ) : null}
      {params.readout && frame !== null ? (
        <Text variant="label" color={universe.label2} style={styles.readout} testID="galaxy-readout">
          {`${target.stop} · every ${stats.interval.toFixed(1)} ms · draw ${stats.draw.toFixed(1)} ms · ${frame.drawn.calls} calls · ${frame.drawn.triangles} triangles · ${frame.drawn.points} points · ${frame.drawn.textures} textures`}
        </Text>
      ) : null}
    </View>
  );
}

/** Which places have a button at this stop: the stars of the galaxy and its heart inside it, the galaxy from its cluster. */
function buttonShown(anchor: GalaxyAnchor, target: GalaxyTarget, flying: boolean): boolean {
  if (flying || !anchor.visible) return false;
  switch (anchor.kind) {
    case 'galaxy':
      return target.stop === 'cluster';
    case 'heart':
      return target.stop === 'galaxy';
    case 'star':
      return target.stop === 'galaxy' || target.stop === 'heart';
    case 'neighbour':
      return target.stop === 'cluster';
  }
}

/** A named place: a 48-point button over its point. Its written name is {@link WrittenNames}'. */
function PlaceButton({ anchor, onPress }: { readonly anchor: GalaxyAnchor; readonly onPress: () => void }) {
  const kind = anchor.kind === 'heart' ? 'a black hole' : anchor.kind === 'galaxy' ? 'a galaxy' : 'a star';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${anchor.name}, ${kind}`}
      onPress={onPress}
      style={[styles.target, { left: anchor.x - TARGET / 2, top: anchor.y - TARGET / 2 }]}
      testID={`galaxy-place-${anchor.id}`}
    />
  );
}

/** Roughly how wide a name is written, layout points: mono caps are wider per letter than the names of stars. */
const nameWidth = (text: string, mono: boolean): number => text.length * (mono ? 7.4 : 7) + 8;
const NAME_HEIGHT = 16;

/**
 * The names written on the sky, for the eye only (each button already says its name): under each light, or over it
 * where that would overlap, the black hole's first (`placeNames`).
 */
function WrittenNames({ anchors }: { readonly anchors: readonly GalaxyAnchor[] }) {
  const ordered = [...anchors].sort((a, b) => Number(b.kind === 'heart') - Number(a.kind === 'heart'));
  const text = (anchor: GalaxyAnchor): string => (anchor.kind === 'heart' ? anchor.name.toUpperCase() : anchor.name);
  const toPlace: NameToPlace[] = ordered.map((anchor) => ({
    id: anchor.id,
    x: anchor.x,
    y: anchor.y,
    width: nameWidth(text(anchor), anchor.kind === 'heart'),
    height: NAME_HEIGHT,
    below: anchor.kind === 'heart' ? anchor.radiusPx * 2.6 + 6 : anchor.kind === 'galaxy' ? anchor.radiusPx * 0.62 : 10,
    above: anchor.kind === 'galaxy' ? anchor.radiusPx * 0.62 : 14,
  }));
  const byId = new Map(ordered.map((anchor) => [anchor.id, anchor] as const));
  return (
    <View
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
    >
      {placeNames(toPlace).map((placed) => {
        const anchor = byId.get(placed.id)!;
        const heart = anchor.kind === 'heart';
        return (
          <View key={placed.id} style={[styles.name, { left: placed.x - 120, top: placed.top }]}>
            <Text
              variant={heart ? 'monoXs' : 'spaceLabel'}
              color={universe.label}
              align="center"
              numberOfLines={1}
              style={heart ? styles.heartName : styles.placeName}
            >
              {text(anchor)}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

/** The black hole's card (the prototype's, map section 3.2). "Fall in" is the next session's: shown, not yet live. */
function HoleCard({ fixture, onClose }: { readonly fixture: GalaxyFixture; readonly onClose: () => void }) {
  return (
    <View style={styles.card} accessibilityRole="none" testID="galaxy-hole-card" accessibilityViewIsModal>
      <View style={styles.cardTop}>
        <Text variant="label" color={universe.ink2} style={styles.kicker}>
          {`The black hole at the heart of ${fixture.name}`}
        </Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={styles.close}>
          <Text variant="title" color={universe.ink}>
            ×
          </Text>
        </Pressable>
      </View>
      <Text variant="title" color={universe.ink} style={styles.question}>
        {fixture.question}
      </Text>
      <Text variant="bodyS" color={universe.ink}>
        The question everything here circles. You know its shape from what turns round it. When this topic outgrew one
        star, its first sun fell in and became this. Fall in, and the whole field turns inside out around you.
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Fall in (not built yet)"
        accessibilityState={{ disabled: true }}
        disabled
        style={styles.fallIn}
      >
        <Text variant="label" color={universe.paper}>
          Fall in
        </Text>
      </Pressable>
      <Text variant="label" color={universe.ink2}>
        The fall and the inside are built in the next session.
      </Text>
    </View>
  );
}

/** The plain list, as when 3D is missing: the galaxy, its black hole and its stars, each a named button. */
function PlainGalaxy({ fixture, failure }: { readonly fixture: GalaxyFixture; readonly failure: string | null }) {
  const [opened, setOpened] = useState<string | null>(null);
  const row = (id: string, name: string, line: string) => (
    <Pressable
      key={id}
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${line}`}
      onPress={() => setOpened(id)}
      style={[styles.row, opened === id ? styles.rowOpen : null]}
      testID={`galaxy-row-${id}`}
    >
      <Text variant="bodyS" color={universe.label}>
        {name}
      </Text>
      <Text variant="label" color={universe.label2}>
        {line}
      </Text>
    </Pressable>
  );
  return (
    <ScrollView testID="galaxy-plain" style={styles.page} contentContainerStyle={styles.plain}>
      <Text variant="title" color={universe.label} heading={1}>
        {fixture.name}
      </Text>
      <Text variant="label" color={universe.label2}>
        {`A galaxy · ${fixture.stars.length} stars turning round one black hole`}
      </Text>
      {failure === null ? null : <Text variant="label" color={universe.label2}>{`3D is not drawn (${failure}).`}</Text>}
      {row('heart', `The heart of ${fixture.name}`, `A black hole · ${fixture.question}`)}
      {fixture.stars.map((star) =>
        row(star.id, star.name, `A star · ${star.planets.map((planet) => planet.name).join(', ')}`),
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: universe.sky },
  header: { position: 'absolute', left: 16, right: 64, top: 0, gap: 4 },
  backPill: {
    alignSelf: 'flex-start',
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 999,
    justifyContent: 'center',
    backgroundColor: universe.paper,
    marginBottom: 8,
  },
  title: { fontSize: 30, lineHeight: 34 },
  target: { position: 'absolute', width: TARGET, height: TARGET, borderRadius: TARGET / 2 },
  name: { position: 'absolute', width: 240, height: NAME_HEIGHT, alignItems: 'center' },
  placeName: { textShadowColor: 'rgba(0,0,0,0.95)', textShadowRadius: 6 },
  heartName: { opacity: 0.9 },
  note: { position: 'absolute', left: 16, right: 16, bottom: 120 },
  hints: { position: 'absolute', right: 20, bottom: 16 },
  readout: { position: 'absolute', left: 12, bottom: 12, right: 12 },
  card: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 16,
    maxWidth: 520,
    alignSelf: 'center',
    padding: 20,
    gap: 10,
    borderRadius: 24,
    backgroundColor: universe.paper,
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  kicker: { flex: 1 },
  close: { width: TARGET, height: TARGET, alignItems: 'center', justifyContent: 'center' },
  question: { fontSize: 21, lineHeight: 25 },
  fallIn: {
    alignSelf: 'flex-start',
    minHeight: 48,
    paddingHorizontal: 22,
    borderRadius: 999,
    justifyContent: 'center',
    backgroundColor: universe.ink,
    opacity: 0.45,
  },
  plain: { padding: 20, gap: 8 },
  row: { minHeight: TARGET, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 12, gap: 2 },
  rowOpen: { backgroundColor: 'rgba(255,253,242,0.08)' },
});
