/** The keys that work on a desktop, in the corner of the map. */
import { StyleSheet, View } from 'react-native';
import { layer, radius, space, spacing } from '@knowscroll/design-tokens';
import { Text } from '@knowscroll/ui';

export function KeyHints({
  globe,
  voyage,
  map,
  outer,
  oneStop,
  ownShip,
  play,
}: {
  globe: boolean;
  voyage: boolean;
  map: boolean;
  outer: boolean;
  /** Past the rim, + and Esc come down one stop (to the web) rather than all the way to your universe. */
  oneStop: boolean;
  /** Your own ship, whose sheet `Y` opens; a friend's Universe has none. */
  ownShip: boolean;
  /** The play's keys that work here, in your own Universe (`voyage/play/`): at a star all three, where dust floats only T. */
  play: 'star' | 'dust' | null;
}) {
  const hint = (keys: string, action: string) => (
    <View key={action} style={styles.hint}>
      <Text variant="metaS" color={space.label} style={styles.key}>
        {keys}
      </Text>
      <Text variant="meta" color={space.label2}>
        {action}
      </Text>
    </View>
  );
  // The new look: arrows turn, + and - move one stop (at every stop: from a globe + lands), and the ship is dragged. A
  // column, not the prototype's one line: that line is wider than the room beside the notice on a 1024 px desktop.
  if (voyage && outer)
    return (
      <View pointerEvents="none" style={[styles.hints, styles.voyageHints]} testID="universe-key-hints">
        {hint('← → ↑ ↓', 'look round')}
        {hint('+', oneStop ? 'back one stop' : 'back to your universe')}
        {hint('Esc', oneStop ? 'back one stop' : 'back to your universe')}
      </View>
    );
  if (voyage)
    return (
      <View pointerEvents="none" style={[styles.hints, styles.voyageHints]} testID="universe-key-hints">
        <Text variant="meta" color={space.label2}>
          Drag turns
        </Text>
        <Text variant="meta" color={space.label2}>
          Drag your ship to fly
        </Text>
        {hint('← → ↑ ↓', 'turn')}
        {hint('W A S D', 'fly the ship')}
        {ownShip ? hint('Y', 'your ship') : null}
        {play === 'star' ? hint('I J K L', 'move the sun') : null}
        {play === 'star' ? hint('P', 'pull a planet') : null}
        {play !== null ? hint('T', 'stir the dust') : null}
        {hint('+ −', 'one stop')}
        {map ? hint('M', 'map of the planet') : null}
        {hint('/', 'search')}
        {hint('Esc', 'back up')}
      </View>
    );
  return (
    <View pointerEvents="none" style={styles.hints}>
      {hint('← → ↑ ↓', globe ? 'Turn' : 'Pan')}
      {globe ? null : hint('+ −', 'Zoom')}
      {hint('/', 'Search')}
      {hint('Esc', 'Back up a level')}
    </View>
  );
}

const styles = StyleSheet.create({
  /** Bottom right, clear of the chips that sit bottom left, and above the map's clouds. */
  hints: {
    position: 'absolute',
    right: spacing[6],
    bottom: spacing[5],
    flexDirection: 'row',
    gap: spacing[4],
    zIndex: layer.mediaOverlay,
  },
  /**
   * The new look's hints are a column in the bottom right corner, narrow enough to stand clear of the notice that is
   * centred above the chips on a 1024 px desktop. Their ground is light land, so they have a dark backing, as the
   * frame-rate readout has.
   */
  voyageHints: {
    flexDirection: 'column',
    alignItems: 'flex-end',
    rowGap: spacing[1],
    bottom: spacing[3],
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[1],
    borderRadius: radius.md,
    backgroundColor: 'rgba(2, 3, 8, 0.6)',
  },
  hint: { flexDirection: 'row', alignItems: 'center', gap: spacing[2] },
  key: { paddingHorizontal: spacing[2], paddingVertical: 2, borderRadius: 6, borderWidth: 1, borderColor: space.edge },
});
