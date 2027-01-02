import { StyleSheet, View } from 'react-native';
import { EdgeTab } from '@knowscroll/ui';
import {
  continuationLabel,
  continuationName,
  type ReadyContinuation,
  type ReelContinuations,
} from '../encounter/continuation-intent';

/** Room an edge tab takes from what stands beside it. */
export const EDGE_TAB_WIDTH = 76;

/** What the tabs take from each side of the row they stand in: the title, and on a short screen the progress row too. */
export const roomForTabs = ({ next, previous }: ReelContinuations) => ({
  start: previous === undefined ? 0 : EDGE_TAB_WIDTH,
  end: next === undefined ? 0 : EDGE_TAB_WIDTH,
});

/** The yellow Part tab, the dashed Related tab and the previous step, on the Reel's edges (E05). */
export function ReelPartTabs({
  continuations: { next, previous },
  disabled,
  bottom,
  onGo,
}: {
  readonly continuations: ReelContinuations;
  readonly disabled: boolean;
  /** How far the tabs stand from the bottom of the Reel. */
  readonly bottom: number;
  readonly onGo: (state: ReadyContinuation, direction: 'next' | 'previous') => void;
}) {
  return (
    <View testID="encounter-continuation-edges" style={styles.fill} pointerEvents="box-none">
      {previous ? (
        <View style={[styles.startEdge, { bottom }]}>
          <EdgeTab
            kind="previous"
            label={continuationLabel(previous)}
            accessibilityLabel={continuationName(previous, 'previous')}
            disabled={disabled}
            onPress={() => onGo(previous, 'previous')}
          />
        </View>
      ) : null}
      {next ? (
        <View style={[styles.endEdge, { bottom }]}>
          <EdgeTab
            kind={next.relation.kind === 'series_step' ? 'part' : 'related'}
            label={continuationLabel(next)}
            accessibilityLabel={continuationName(next)}
            disabled={disabled}
            onPress={() => onGo(next, 'next')}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minHeight: 0 },
  startEdge: { position: 'absolute', left: 0 },
  endEdge: { position: 'absolute', right: 0 },
});
