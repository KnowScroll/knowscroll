/**
 * The places of one frame drawn over the canvas: their names and buttons, the stations, the pennants, and the press
 * layer under them.
 */
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View, type GestureResponderEvent } from 'react-native';
import Svg from 'react-native-svg';
import { target } from '@knowscroll/design-tokens';
import { LandmarkMark } from '../collection/landmark-mark';
import { BodyTarget, KIND_PHRASE, MapLabel } from '../scene-parts';
import { CROWDED_TARGET } from '../space/separate-targets';
import type { SpaceAnchor } from '../space/space-surface';
import { strongNameHalo } from './groups/cluster-phone';
import { HIDDEN } from './hidden-from-readers';
import { STOPS, type Stop } from './ladder';
import type { LandmarkPoint } from './landmark-points';
import { NameFadeIn, type FadedNames } from './name-fade';
import type { Point } from './outer/friend-field';
import { placeNames, writtenName } from './place-names';
import { onStage, placeTargets, type Box } from './rail-stops';
import { smooth } from '../space/paint';
import { NAME_LEAST, nameOpacity } from './screen-effects';
import { SceneEffects, type ScreenEffects } from './screen-layers';
import { CommonSky, SearchSky, type SearchAnswer } from './search-sky';
import type { StageRoom } from './stage-room';
import { StationLayer } from './station-layer';
import { stationSize, type StationLook } from './station-look';
import { BODIES_NAMED_FROM, BODIES_NAMED_FULL } from './web/web-look';

/** The light a name keeps when "What we have in common" is on and its system is not shared. */
const UNSHARED_NAME = { opacity: 0.4 } as const;

/** The square a station's picture covers. */
const stationBox = (anchor: SpaceAnchor): Box => {
  const width = stationSize(anchor.radiusPx);
  return { x: anchor.x - width / 2, y: anchor.y - width / 2, width, height: width };
};

export function VoyageOverlay({
  bodies = 1,
  anchors,
  written,
  keepOff,
  room,
  railHits,
  calm,
  size,
  effects,
  stop,
  visitor,
  desktop,
  focusId,
  hereId,
  hereAt,
  ground,
  litId,
  fadedNames,
  onLight,
  onPlace,
  onBare,
  onStation,
  onDust,
  search,
  stars = [],
  stationLooks,
  reducedMotion,
  landmarks,
  pennantScale,
}: {
  /** How much of the stars' bodies is drawn, 0 to 1 (`web/web-look.ts`): 1 anywhere but between your first stars and the web. */
  readonly bodies?: number;
  readonly anchors: readonly SpaceAnchor[];
  /** The kinds whose names are written beside them at this stop; the others are named for a screen reader only. */
  readonly written: readonly SpaceAnchor['kind'][];
  /** Where no name may sit, beside the header and the chips: a star's sun. */
  readonly keepOff: readonly Box[];
  /** What the screen's chrome leaves of the stage, as the surface measured it; null where none was told. */
  readonly room: StageRoom | null;
  /** The rail's buttons: no place's tap target stands under one (`placeTargets`). */
  readonly railHits: readonly Box[];
  /** With Lately on, the stars and planets that are quiet: their names dim to 0.7. */
  readonly calm: ReadonlySet<string>;
  readonly size: { readonly width: number; readonly height: number };
  /** What the layers under the names read (`SceneEffects`). */
  readonly effects: ScreenEffects;
  readonly stop: Stop;
  readonly visitor: boolean;
  readonly desktop: boolean;
  readonly focusId: string | null;
  /** The region the ship stands on, named "you are here" under it; null above the ground. */
  readonly hereId: string | null;
  /** Where the pill hangs when the ship is not over its region's own point (the ground under the ship); null: on the region's point. */
  readonly hereAt: Point | null;
  /** The camera is at the ground: a region's name is written heavier and larger. */
  readonly ground: boolean;
  /** The place a finger, a mouse or the keyboard is on: its name comes forward (the scene lights it). */
  readonly litId: string | null;
  /** The names already faded in during this visit to the planet (`name-fade.tsx`). */
  readonly fadedNames: FadedNames;
  /** A place's button is touched, hovered or focused (`on`), or that ends. */
  readonly onLight: (id: string, on: boolean) => void;
  readonly onPlace: (id: string) => void;
  /**
   * A tap on the planet's land that no name took, under every name: focuses the opened region there, or on bare ground
   * opens the map of the whole planet (`bare-tap.ts`). At the planet stop and on the ground.
   */
  readonly onBare?: (event: GestureResponderEvent) => void;
  readonly onStation: (id: string) => void;
  readonly onDust: () => void;
  /** The sky's answer to an open search, drawn over everything but the buttons' touches. */
  readonly search?: SearchAnswer;
  /** The stars this stop draws, named or not: the whole sky from the whole universe, only the star you are at below it. */
  readonly stars?: readonly SpaceAnchor[];
  /** What each room's station is drawn from, by room id. */
  readonly stationLooks: ReadonlyMap<string, StationLook>;
  readonly reducedMotion: boolean;
  /** The pennants of the planet in view, by key, for their finish. */
  readonly landmarks: readonly LandmarkPoint[];
  readonly pennantScale: number;
}) {
  const shown = anchors.filter((anchor) => anchor.visible && anchor.kind !== 'landmark');
  const pennants = anchors.filter((anchor) => anchor.visible && anchor.kind === 'landmark');
  const stations = shown.filter((anchor) => anchor.kind === 'station');
  // A name fades in with the size of what it names, never pops; one too faint to see is not drawn (nor does it keep another
  // off), and its button stays.
  // As the camera climbs to the web and the bodies shrink away, names (and the stations' pictures) go with them: a name is
  // never full size beside a sun that is not.
  const kept = smooth(BODIES_NAMED_FROM, BODIES_NAMED_FULL, bodies);
  const smallStars = STOPS[stop].smallStarsNamed === true;
  const fades = new Map(
    shown.map((anchor) => [anchor.id, nameOpacity(anchor.kind, anchor.radiusPx, smallStars) * kept]),
  );
  const names = placeNames(
    shown.filter((anchor) => written.includes(anchor.kind) && (fades.get(anchor.id) ?? 1) >= NAME_LEAST),
    size,
    focusId,
    hereId,
    hereAt,
    ground,
    // A name is kept off the stations' pictures too, which are larger than the bodies they stand beside.
    [...keepOff, ...stations.map(stationBox)],
    room,
  );
  // Bodies orbit and pass close: crowded targets shrink and step apart so each stays a target of its own, and a view that
  // leans a star toward the right edge never leaves its button under the rail's: the hit area steps aside, the star stays.
  const targets = new Map(
    placeTargets(
      shown.map((anchor) => ({ id: anchor.id, x: anchor.x, y: anchor.y, size: target.comfortable })),
      railHits,
      size,
    ).map((box) => [box.id, box]),
  );
  // A friend's Universe: the systems you share are ringed under the names from the start, and read out as shared. Only
  // "What we have in common" dims the rest of the sky and the names of the systems that are not shared.
  const ringed = search?.shows === 'common' || search?.shows === 'rings' ? new Set(search.lit ?? []) : undefined;
  const dims = search?.shows === 'common';
  // At a cluster's stop on a phone the stars' names have a wider dark halo: the scenery behind them is busy.
  const haloed = stop === 'cluster' && strongNameHalo(size.width);
  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <SceneEffects effects={effects} size={size} stop={stop} visitor={visitor} desktop={desktop} />
      {/* Under every name, so a name always wins. It is neither named nor a tab stop: the region's name is the button a keyboard and a screen reader reach (and the chip "Map of …" on the ground), and it answers the sea and land not reached the same way, so it never tells a person which land is closed. */}
      {onBare ? (
        <Pressable
          style={StyleSheet.absoluteFill}
          focusable={false}
          tabIndex={-1}
          accessibilityRole="button"
          {...HIDDEN}
          onPress={onBare}
          testID={ground ? 'voyage-ground-press' : 'voyage-globe-press'}
        />
      ) : null}
      {ringed ? <CommonSky shared={[...ringed]} anchors={stars} size={size} dim={dims} /> : null}
      {stations.length > 0 ? (
        <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, kept < 1 ? { opacity: kept } : null]}>
          <StationLayer anchors={stations} looks={stationLooks} reducedMotion={reducedMotion} />
        </View>
      ) : null}
      {pennants.length > 0 ? <Pennants anchors={pennants} landmarks={landmarks} scale={pennantScale} /> : null}
      {shown.map((anchor) => {
        const box = targets.get(anchor.id)!;
        if (anchor.kind === 'dust')
          return (
            <BodyTarget
              key={anchor.id}
              x={box.x}
              y={box.y}
              size={box.size}
              floor={CROWDED_TARGET}
              tabbable={onStage({ x: box.x, y: box.y, size: Math.max(box.size, CROWDED_TARGET) }, size)}
              label="Dust: something is forming"
              onPress={onDust}
              testID={`voyage-dust-${anchor.id}`}
            />
          );
        // Stations and pennants are not bodies: a station is a room, a pennant is never in this list (`Pennants`).
        // The new look calls a system a star in every word (D1, 30 November), so a screen reader hears "a star".
        const kind =
          anchor.kind === 'station' || anchor.kind === 'landmark'
            ? undefined
            : anchor.kind === 'system'
              ? 'star'
              : anchor.kind;
        const name = names.get(anchor.id);
        // Common: the names of systems you do not share drop to 0.4; those you share are announced as such.
        const shared = anchor.kind === 'system' && ringed?.has(anchor.id) === true;
        const unshared = dims && anchor.kind === 'system' && !shared;
        return (
          <View key={anchor.id} pointerEvents="box-none" style={StyleSheet.absoluteFill}>
            {name === undefined ? null : dims && (shared || unshared) ? (
              // While "What we have in common" is on, each system's name has a wrapper that says how much light it keeps.
              <View
                pointerEvents="none"
                testID={`voyage-name-${anchor.id}`}
                style={[StyleSheet.absoluteFill, unshared ? UNSHARED_NAME : null]}
              >
                <MapLabel
                  label={name}
                  text={writtenName(anchor, hereId)}
                  variant="plain"
                  calm={calm.has(anchor.id)}
                  fade={fades.get(anchor.id) ?? 1}
                  lit={litId === anchor.id}
                />
              </View>
            ) : (
              <WrapRegionName
                id={anchor.id}
                faded={fadedNames}
                fade={anchor.kind === 'region'}
                reducedMotion={reducedMotion}
              >
                <MapLabel
                  label={name}
                  text={writtenName(anchor, hereId)}
                  variant={
                    anchor.id === hereId ? 'here' : anchor.kind === 'region' ? (ground ? 'ground' : 'land') : 'plain'
                  }
                  calm={calm.has(anchor.id)}
                  fade={fades.get(anchor.id) ?? 1}
                  lit={litId === anchor.id}
                  strongHalo={haloed && anchor.kind === 'system'}
                />
              </WrapRegionName>
            )}
            <BodyTarget
              x={box.x}
              y={box.y}
              size={box.size}
              floor={CROWDED_TARGET}
              tabbable={onStage({ x: box.x, y: box.y, size: Math.max(box.size, CROWDED_TARGET) }, size)}
              label={
                anchor.kind === 'station'
                  ? `${anchor.name}, a room`
                  : shared
                    ? `${anchor.name}, ${KIND_PHRASE.star}, you have this too`
                    : anchor.name
              }
              {...(kind && !shared ? { kind } : {})}
              onLight={(on) => onLight(anchor.id, on)}
              onPress={() => (anchor.kind === 'station' ? onStation(anchor.id) : onPlace(anchor.id))}
              testID={`voyage-${anchor.kind}-${anchor.id}`}
            />
          </View>
        );
      })}
      {search && ringed === undefined ? <SearchSky answer={search} anchors={stars} size={size} scale={bodies} /> : null}
    </View>
  );
}

/** A region's name comes in over a moment as it is first drawn (`name-fade.tsx`); every other name is as it was. */
function WrapRegionName({
  id,
  faded,
  fade,
  reducedMotion,
  children,
}: {
  readonly id: string;
  readonly faded: FadedNames;
  readonly fade: boolean;
  readonly reducedMotion: boolean;
  readonly children: ReactNode;
}) {
  return fade ? (
    <NameFadeIn id={id} faded={faded} reducedMotion={reducedMotion}>
      {children}
    </NameFadeIn>
  ) : (
    children
  );
}

/**
 * The pennants of what the person earned on the planet in view, where the globe faces the camera: the old globe's
 * `LandmarkMark`, standing on its spot. Not a place: never tapped, never a target for the ship, and hidden from
 * assistive technology, which reads the landmarks in the collection's list. It does not move, so reduced motion changes
 * nothing about it.
 */
function Pennants({
  anchors,
  landmarks,
  scale,
}: {
  readonly anchors: readonly SpaceAnchor[];
  readonly landmarks: readonly LandmarkPoint[];
  readonly scale: number;
}) {
  const tiers = new Map(landmarks.map((landmark) => [landmark.key, landmark.tier]));
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} {...HIDDEN} testID="voyage-pennants">
      <Svg width="100%" height="100%">
        {anchors.map((anchor) => {
          // An anchor of a landmark the planet no longer holds (a frame older than the read) is not drawn.
          const tier = tiers.get(anchor.id);
          return tier === undefined ? null : (
            <LandmarkMark key={anchor.id} at={{ x: anchor.x, y: anchor.y }} tier={tier} scale={scale} />
          );
        })}
      </Svg>
    </View>
  );
}
