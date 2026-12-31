import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { spacing, universe } from '@knowscroll/design-tokens';
import { ScreenReaderOnly, Text } from '@knowscroll/ui';
import { viewOf } from './access-edit';
import { betweenWords, draftWords, entryWords, putBackWords, refusalWords } from './access-words';
import type { AccessEditing } from './use-access-edit';
import { usePanelLook } from './panel-look';
import { PanelButton } from './panel-parts';

/** What the bar says about the wish: first what others saved in between, then what a save would do or why it cannot be done. */
export function barWords(editing: AccessEditing, ownAccountId: string): string {
  const { wish, between, answer, impact, saved, draft, saveFailed } = editing;
  const others = between.length === 0 ? [] : [betweenWords(between, ownAccountId)];
  if (wish === undefined) return [...others, 'Nothing of yours is left to save.'].join(' ');
  if (saveFailed) return [...others, 'KnowScroll did not answer. Your changes are still here.'].join(' ');
  switch (answer.status) {
    case 'unanswered':
      return [...others, 'KnowScroll could not count who this touches.'].join(' ');
    case 'refused':
      return [...others, refusalWords(answer.refusal, viewOf(saved, draft))].join(' ');
    case 'counting':
      if (impact.length === 0) return [...others, 'Counting who this touches.'].join(' ');
      break;
    case 'ready':
  }
  if (wish.kind === 'draft') return [...others, draftWords(wish.draft, impact)].join(' ');
  const later = answer.status === 'ready' ? answer.laterChanges : [];
  const loaded = [...between, ...wish.newer];
  const names = later.map((revision) => {
    const entry = loaded.find((one) => one.revision === revision);
    return entry === undefined ? `change ${String(revision)}` : entryWords(entry);
  });
  return [...others, putBackWords(wish.entry, impact, names)].join(' ');
}

/**
 * The bar with the one Save of the panel. It is there while something waits to be saved, and says in words what a save does. What
 * it says is a live region, so a screen reader hears the numbers change.
 */
export function SaveBar({
  editing,
  ownAccountId,
  onHeight,
}: {
  readonly editing: AccessEditing;
  readonly ownAccountId: string;
  /** How much of the page the bar covers. */
  readonly onHeight: (height: number) => void;
}) {
  const look = usePanelLook();
  const insets = useSafeAreaInsets();
  const { wish, between, answer, saving, saveFailed, justSaved, cancel, save, countAgain } = editing;
  const open = wish !== undefined || between.length > 0;
  const unanswered = answer.status === 'unanswered';
  return (
    <View
      role="status"
      onLayout={(event: LayoutChangeEvent) => onHeight(event.nativeEvent.layout.height)}
      style={[styles.place, { bottom: insets.bottom + spacing[4] }]}
      pointerEvents="box-none"
    >
      {open ? (
        <View style={[styles.bar, { backgroundColor: look.bar, borderColor: look.barEdge }]} testID="access-bar">
          <Text variant="rowTitle" color={universe.paper} style={styles.words}>
            {barWords(editing, ownAccountId)}
          </Text>
          <View style={styles.buttons}>
            <PanelButton
              kind="cancel"
              label={wish === undefined ? 'Close' : 'Cancel'}
              disabled={saving}
              onPress={cancel}
            />
            {wish === undefined ? null : unanswered ? (
              <PanelButton kind="save" label="Try again" onPress={countAgain} />
            ) : (
              <PanelButton
                kind="save"
                label={saveFailed ? 'Save again' : 'Save'}
                disabled={answer.status !== 'ready'}
                busy={saving}
                onPress={save}
              />
            )}
          </View>
        </View>
      ) : justSaved ? (
        <ScreenReaderOnly>
          <Text variant="notice">Saved.</Text>
        </ScreenReaderOnly>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  place: { position: 'absolute', left: spacing[4], right: spacing[4] },
  bar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    rowGap: spacing['2.5'],
    columnGap: spacing[4],
    paddingVertical: spacing[3],
    paddingLeft: spacing[5],
    paddingRight: spacing['3.5'],
    borderWidth: 1,
    borderRadius: 24,
    boxShadow: '0px 14px 40px 0px rgba(21,48,42,0.32)',
  },
  words: { flexGrow: 1, flexShrink: 1, flexBasis: 260, fontWeight: '500' },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[4] },
});
