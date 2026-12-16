import { StyleSheet, View } from 'react-native';
import { spacing, universe } from '@knowscroll/design-tokens';
import { CardButton, CardRow, cardRule, Text } from '@knowscroll/ui';
import { PartWorldDisc } from '../threads/part-world';
import type { ThreadRoot } from './thread-roots';

const kindWord = ({ metadata }: ThreadRoot) => (metadata.kind === 'reel' ? 'Reel' : 'Scroll');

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
        <PartWorldDisc assetId={work.target.assetId} size={52} />
        <View style={styles.words}>
          <Text variant="cardTitle" color={universe.ink} numberOfLines={2}>
            {work.metadata.title}
          </Text>
          <Text variant="meta" color={universe.ink2}>
            {kindWord(work)}
          </Text>
        </View>
      </View>
      {onChange === undefined ? null : <CardButton kind="quiet" label="Choose another" onPress={onChange} />}
    </View>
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
        <View key={work.target.assetId} role="listitem" style={n === 0 ? null : cardRule}>
          <CardRow
            leading={<PartWorldDisc assetId={work.target.assetId} size={40} />}
            label={work.metadata.title}
            detail={kindWord(work)}
            onPress={() => onPick(work)}
          />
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
});
