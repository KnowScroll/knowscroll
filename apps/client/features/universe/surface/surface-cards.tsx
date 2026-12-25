/** The card over the map for what is picked there, and the two quiet notes of the map. */
import type { Dispatch, ReactNode, SetStateAction } from 'react';
import { StyleSheet, View } from 'react-native';
import { content, space, spacing } from '@knowscroll/design-tokens';
import { IconButton, Text } from '@knowscroll/ui';
import type { PlanetPalette } from '../planet/planet-palette';
import { SpaceChip } from '../space-chip';
import { PlanetCard, RegionCard, SystemCard } from '../universe-cards';
import { isQuiet, type UniverseIndex, type UniverseView } from '../universe-layout';
import type { UniversePlace, UniverseMapSession, UniverseViewState } from '../universe-session';

export function cardOf({
  session,
  state,
  index,
  view,
  places,
  picked,
  regionCard,
  simple,
  palette,
  searching,
  voyage,
  dustNote,
  setDustNote,
}: {
  readonly session: UniverseMapSession;
  readonly state: UniverseViewState;
  readonly index: UniverseIndex;
  readonly view: UniverseView;
  readonly places: readonly UniversePlace[];
  readonly picked: UniversePlace | undefined;
  /** The focused region, where its card shows: not while the region's own map takes its place. */
  readonly regionCard: UniversePlace | undefined;
  readonly simple: boolean;
  readonly palette: PlanetPalette | undefined;
  readonly searching: boolean;
  readonly voyage: boolean;
  readonly dustNote: boolean;
  readonly setDustNote: Dispatch<SetStateAction<boolean>>;
}): ReactNode {
  return regionCard ? (
    <RegionCard session={session} state={state} place={regionCard} solid={simple} {...(palette ? { palette } : {})} />
  ) : picked?.kind === 'planet' && !searching ? (
    <PlanetCard
      session={session}
      place={picked}
      system={places.find((place) => place.id === picked.parentId)?.label}
      countries={index.regions.get(picked.id)?.length ?? 0}
      hereRegion={hereRegionName(index, state.youWereHere, picked.id)}
    />
  ) : picked?.kind === 'system' && !searching ? (
    <SystemCard session={session} place={picked} star={voyage} />
  ) : dustNote && view.kind === 'universe' && state.dust.cues.length > 0 ? (
    <DustNote onClose={() => setDustNote(false)} />
  ) : null;
}

/** The name of the region the person left from, when it is on this planet. */
function hereRegionName(index: UniverseIndex, hereRegionId: string | null, planetId: string): string | undefined {
  const region = hereRegionId ? index.byId.get(hereRegionId) : undefined;
  return region?.parentId === planetId ? region.label : undefined;
}

/** Every planet of the system is quiet: say so kindly and offer a way back in. */
export function isDormant(index: UniverseIndex, systemId: string): boolean {
  const planets = index.planets.get(systemId) ?? [];
  return planets.length > 0 && planets.every(isQuiet);
}

export function DormantNote({
  session,
  index,
  systemId,
}: {
  session: UniverseMapSession;
  index: UniverseIndex;
  systemId: string;
}) {
  const first = (index.planets.get(systemId) ?? [])[0];
  return (
    <View style={styles.dormant}>
      <Text variant="body" color={space.label}>
        Quiet for a while. Pick up anywhere.
      </Text>
      {first ? (
        <SpaceChip variant="solid" label={`Open ${first.label}`} onPress={() => session.focus(first.objectId)} />
      ) : null}
    </View>
  );
}

/** What dust means, in one calm sentence: no topic, no count, no promise (U01 "Emerging"). */
function DustNote({ onClose }: { onClose: () => void }) {
  return (
    <View testID="universe-dust-note" style={styles.dustNote} role="status">
      <Text variant="bodyS" style={styles.dustText}>
        Recent explorations are gathering here.
      </Text>
      <IconButton icon="close" label="Close note" variant="plain" onPress={onClose} />
    </View>
  );
}

const styles = StyleSheet.create({
  dustNote: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    backgroundColor: content.paper,
    borderRadius: 18,
    paddingLeft: spacing[4],
    paddingRight: spacing[1],
  },
  dustText: { flexShrink: 1, paddingVertical: spacing[3] },
  dormant: { gap: spacing[2], alignItems: 'flex-start' },
});
