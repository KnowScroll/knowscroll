import { StyleSheet, View } from 'react-native';
import { spacing, universe } from '@knowscroll/design-tokens';
import { CardButton, PressScale, Text, useFocusRing } from '@knowscroll/ui';
import { PartWorldDisc } from '../threads/part-world';
import type { ThreadRoot } from './thread-roots';

const kindWord = ({ metadata }: ThreadRoot) => (metadata.kind === 'reel' ? 'Reel' : 'Scroll');

function Work({ work, strong = false }: { readonly work: ThreadRoot; readonly strong?: boolean }) {
  return (
    <>
      <PartWorldDisc assetId={work.target.assetId} size={strong ? 52 : 40} />
      <View style={styles.words}>
        <Text variant={strong ? 'cardTitle' : 'ui'} color={universe.ink} numberOfLines={2}>
          {work.metadata.title}
        </Text>
        <Text variant="meta" color={universe.ink2}>
          {kindWord(work)}
        </Text>
      </View>
    </>
  );
}

/** The Reel or Scroll that was picked, in a box, with a way to pick another. */
export function PickedWork({
  work,
  onChange,
}: {
  readonly work: ThreadRoot;
  readonly onChange?: (() => void) | undefined;
}) {
  return (
    <View style={styles.picked}>
      <View style={styles.box} testID="picked-work">
        <Work work={work} strong />
      </View>
      {onChange === undefined ? null : <CardButton kind="quiet" label="Choose another" onPress={onChange} />}
    </View>
  );
}

function WorkRow({ work, onPick }: { readonly work: ThreadRoot; readonly onPick: () => void }) {
  const focus = useFocusRing('onLight');
  return (
    <PressScale
      {...focus.props}
      row
      accessibilityRole="button"
      accessibilityLabel={`${work.metadata.title}, ${kindWord(work)}`}
      onPress={onPick}
      style={[styles.row, focus.style]}
    >
      <Work work={work} />
    </PressScale>
  );
}

/** Reels and Scrolls to pick one from. Picking one does nothing but pick it. */
export function WorkList({
  label,
  works,
  onPick,
}: {
  readonly label: string;
  readonly works: readonly ThreadRoot[];
  readonly onPick: (work: ThreadRoot) => void;
}) {
  return (
    <View role="list" accessibilityLabel={label}>
      {works.map((work, n) => (
        <View key={work.target.assetId} role="listitem" style={n === 0 ? null : styles.ruled}>
          <WorkRow work={work} onPick={() => onPick(work)} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  words: { flex: 1 },
  picked: { alignItems: 'flex-start', gap: spacing[1] },
  box: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    padding: spacing[3],
    borderRadius: 18,
    borderWidth: 2,
    borderColor: universe.ink,
  },
  ruled: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(21,48,42,0.12)' },
  row: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['3.5'],
    paddingVertical: spacing[2],
    borderRadius: 12,
  },
});
