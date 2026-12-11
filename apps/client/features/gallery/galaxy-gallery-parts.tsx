import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { universe } from '@knowscroll/design-tokens';
import { Text } from '@knowscroll/ui';
import type { GalaxyAnchor } from '../universe/voyage/galaxy/galaxy-renderer';
import { placeNames, type NameToPlace } from '../universe/voyage/galaxy/galaxy-names';
import type { GalaxyFixture } from './galaxy-gallery-fixtures';

/** Named buttons are at least this big, layout points. */
export const TARGET = 48;
const NAME_HEIGHT = 16;

/** A place on screen with how strongly its written name shows (0 to 1). */
export interface ShownPlace {
  readonly anchor: GalaxyAnchor;
  readonly share: number;
}

/** A named place: a 48-point button over its point. Its written name is {@link WrittenNames}'. */
export function PlaceButton({ anchor, onPress }: { readonly anchor: GalaxyAnchor; readonly onPress: () => void }) {
  const kind =
    anchor.kind === 'heart'
      ? 'a black hole'
      : anchor.kind === 'galaxy'
        ? 'a galaxy'
        : anchor.kind === 'planet'
          ? 'a planet'
          : 'a star';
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

/**
 * The names written on the sky, for the eye only (each button already says its name): under each light, or over it
 * where that would overlap, the black hole's first (`placeNames`). Each fades with its share, never popping.
 */
export function WrittenNames({ places }: { readonly places: readonly ShownPlace[] }) {
  const ordered = [...places]
    .filter((place) => place.share > 0.02)
    .sort((a, b) => Number(b.anchor.kind === 'heart') - Number(a.anchor.kind === 'heart'));
  const text = (anchor: GalaxyAnchor): string => (anchor.kind === 'heart' ? anchor.name.toUpperCase() : anchor.name);
  const toPlace: NameToPlace[] = ordered.map(({ anchor }) => ({
    id: anchor.id,
    x: anchor.x,
    y: anchor.y,
    width: nameWidth(text(anchor), anchor.kind === 'heart'),
    height: NAME_HEIGHT,
    below:
      anchor.kind === 'heart'
        ? anchor.radiusPx * 2.6 + 6
        : anchor.kind === 'galaxy'
          ? anchor.radiusPx * 0.62
          : Math.max(10, anchor.radiusPx + 4),
    above: anchor.kind === 'galaxy' ? anchor.radiusPx * 0.62 : Math.max(14, anchor.radiusPx + 6),
  }));
  const byId = new Map(ordered.map((place) => [place.anchor.id, place] as const));
  return (
    <View
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
    >
      {placeNames(toPlace).map((placed) => {
        const { anchor, share } = byId.get(placed.id)!;
        const heart = anchor.kind === 'heart';
        return (
          <View key={placed.id} style={[styles.name, { left: placed.x - 120, top: placed.top, opacity: share }]}>
            <Text
              variant={heart ? 'monoXs' : 'spaceLabel'}
              color={universe.label}
              align="center"
              numberOfLines={1}
              style={styles.placeName}
            >
              {text(anchor)}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

/**
 * The edges of the sky closing in with a flight's thrust (the prototype's, motion map row 17): clear out to a third of
 * the short side from the held point, dark at the corners by up to 0.62. A picture only.
 */
export function ThrustVignette({
  thrust,
  size,
  heldAt,
}: {
  readonly thrust: number;
  readonly size: { readonly width: number; readonly height: number };
  readonly heldAt: number;
}) {
  if (thrust <= 0.05) return null;
  const reach = Math.hypot(size.width, size.height) * 0.62;
  const clear = (Math.min(size.width, 0.62 * size.height) * 0.34) / reach;
  return (
    <Svg width={size.width} height={size.height} style={StyleSheet.absoluteFill} pointerEvents="none" aria-hidden>
      <Defs>
        <RadialGradient
          id="thrust"
          cx={size.width / 2}
          cy={size.height * heldAt}
          r={reach}
          gradientUnits="userSpaceOnUse"
        >
          <Stop offset={clear} stopColor="#020308" stopOpacity={0} />
          <Stop offset={1} stopColor="#020308" stopOpacity={0.62 * thrust} />
        </RadialGradient>
      </Defs>
      <Rect x={0} y={0} width={size.width} height={size.height} fill="url(#thrust)" />
    </Svg>
  );
}

/** The black hole's card (the prototype's, map section 3.2). "Fall in" is the next session's: shown, not yet live. */
export function HoleCard({ fixture, onClose }: { readonly fixture: GalaxyFixture; readonly onClose: () => void }) {
  return (
    <View style={styles.card} role="dialog" aria-modal accessibilityViewIsModal testID="galaxy-hole-card">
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

/** The plain list, as when 3D is missing: the galaxy, its black hole, its stars and their planets, each a named button. */
export function PlainGalaxy({
  fixture,
  failure,
}: {
  readonly fixture: GalaxyFixture;
  readonly failure: string | null;
}) {
  const [opened, setOpened] = useState<string | null>(null);
  const row = (id: string, name: string, line: string, inset = false) => (
    <Pressable
      key={id}
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${line}`}
      onPress={() => setOpened(id)}
      style={[styles.row, inset ? styles.rowInset : null, opened === id ? styles.rowOpen : null]}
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
      {fixture.stars.flatMap((star) => [
        row(star.id, star.name, `A star · ${star.planets.length} planets`),
        ...star.planets.map((planet) => row(planet.id, planet.name, `A planet of ${star.name}`, true)),
      ])}
    </ScrollView>
  );
}

export const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: universe.sky },
  target: { position: 'absolute', width: TARGET, height: TARGET, borderRadius: TARGET / 2 },
  name: { position: 'absolute', width: 240, height: NAME_HEIGHT, alignItems: 'center' },
  placeName: { textShadowColor: 'rgba(0,0,0,0.95)', textShadowRadius: 6 },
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
  rowInset: { marginLeft: 20 },
  rowOpen: { backgroundColor: 'rgba(255,253,242,0.08)' },
});
