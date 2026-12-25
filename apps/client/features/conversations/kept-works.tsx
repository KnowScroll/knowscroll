import { StyleSheet, View } from 'react-native';
import { spacing, universe } from '@knowscroll/design-tokens';
import { CardButton, Skeleton, Text } from '@knowscroll/ui';
import type { KeptItem, KeptState } from '../saved/use-kept';
import type { ThreadRoot } from './thread-roots';
import { WorkList } from './work-pick';

const workOf = ({ assetId, assetRevision, metadata }: KeptItem): ThreadRoot => ({
  target: { assetId, assetRevision },
  metadata,
});
const olderLabels = { more: 'Show what you kept before', loading: 'Loading', failed: 'Try again' } as const;

/** What the person kept, the newest first, to pick one from on a paper card. */
export function KeptWorks({
  kept,
  empty,
  onPick,
  onExplore,
}: {
  readonly kept: KeptState;
  /** Said when nothing was kept yet. */
  readonly empty: string;
  readonly onPick: (work: ThreadRoot) => void;
  readonly onExplore: () => void;
}) {
  if (kept.status === 'loading') return <Skeleton rows={3} label="Loading what you kept" />;
  const explore = <CardButton kind="quiet" label="Find something in Explore" onPress={onExplore} />;
  if (kept.status === 'failed')
    return (
      <View style={styles.body} accessibilityLiveRegion="polite">
        <Text variant="bodyS" color={universe.ink}>
          Can’t load what you kept right now.
        </Text>
        <CardButton wide label="Try again" icon="retry" onPress={kept.again} />
        {explore}
      </View>
    );
  if (kept.items.length === 0 && kept.older === 'none')
    return (
      <View style={styles.body}>
        <Text variant="bodyS" color={universe.ink}>
          {empty}
        </Text>
        {explore}
      </View>
    );
  return (
    <View>
      <WorkList label="What you kept" works={kept.items.map(workOf)} onPick={onPick} />
      {kept.older === 'none' ? null : (
        <View accessibilityLiveRegion="polite" style={styles.older}>
          {kept.older === 'failed' ? (
            <Text variant="meta" color={universe.ink2}>
              Can’t load more right now.
            </Text>
          ) : null}
          <CardButton label={olderLabels[kept.older]} busy={kept.older === 'loading'} onPress={kept.again} />
        </View>
      )}
      {explore}
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: spacing[3], paddingTop: spacing[1] },
  older: { alignItems: 'center', gap: spacing[1], paddingVertical: spacing[2] },
});
